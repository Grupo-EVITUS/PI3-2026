# Entrega Final — Banco de Dados Não Relacional

**Projeto:** SAA — Sistema de Controle de Ausências e Justificativas (PI3-2026, Grupo EVITUS)
**Banco:** MongoDB 7 (modelo de **documentos**), em replica set `rs0`
**Aplicação:** PHP 8.3 + driver oficial `mongodb/mongodb` (extensão `mongodb` 2.5)
**Repositório:** <https://github.com/Grupo-EVITUS/PI3-2026>

Este documento reúne as evidências pedidas na entrega: por que usamos NoSQL, como os dados foram modelados, onde estão o CRUD e as agregações, como a aplicação se conecta ao banco e como instalar e executar o projeto. Cada afirmação aponta para o arquivo do repositório que a comprova.

| Objetivo da entrega | Seção |
|---|---|
| 1. Justificar a escolha do modelo NoSQL | [1](#1-por-que-mongodb-e-por-que-o-modelo-de-documentos) |
| 2. Explicar a modelagem (coleções, documentos, embutidos e referências) | [2](#2-modelagem-dos-dados) |
| 3. Demonstrar CRUD e agregação | [3](#3-crud-na-aplicação) e [4](#4-agregações-e-consultas-elaboradas) |
| 4. Mostrar a conexão da aplicação com o banco | [5](#5-como-a-aplicação-se-conecta-ao-mongodb) |
| 5. Instalar e executar o projeto | [6](#6-instalação-e-execução) |
| Roteiro do vídeo (5 a 10 min) | [ROTEIRO_VIDEO.md](ROTEIRO_VIDEO.md) |

---

## 1. Por que MongoDB e por que o modelo de documentos

### O problema

Todo dia a AOE faz a chamada de uma turma. O sistema precisa guardar **quem estava presente e quem faltou naquele dia**, avisar os responsáveis de cada aluno ausente (push ou e-mail), receber a justificativa por um link sem login e mostrar à Coordenação e à Direção a **frequência por turma e por aluno**. O histórico precisa continuar correto mesmo quando um aluno muda de turma ou é arquivado.

### Por que o modelo de documentos

| Característica do problema | Como o modelo de documentos atende |
|---|---|
| A chamada é **um evento único**: turma + data + lista de todos os alunos com o status de cada um. | Um documento `attendance_sessions` guarda a chamada inteira, com os alunos **embutidos** no array `entries[]`. Uma leitura traz a chamada completa, sem junções. |
| O relatório de frequência lê **muitas chamadas de uma vez**. | A frequência é calculada a partir das chamadas, documento por documento; a taxa sai do próprio array, sem juntar tabelas de alunos e registros. |
| O histórico **não pode mudar** quando o aluno troca de turma ou de nome. | O documento da chamada guarda **snapshots** (`class_name`, `class_shift`, `student_name`, `registration_no`). A turma antiga continua na chamada antiga. |
| Os dados **evoluem** (canal push, lembrete, correção de falta, telefone opcional). | Campos novos entram nos documentos novos sem migração das coleções inteiras; o `$jsonSchema` aceita o campo como opcional e os documentos antigos continuam válidos. |
| Filas de envio (e-mail e push) com reivindicação, tentativas e reserva de e-mail. | A fila é uma coleção de documentos com `status`, `attempts`, `next_attempt_at` e um subdocumento `fallback_email`, atualizados de forma atômica. |

### Por que não os outros modelos NoSQL

| Modelo | Por que não foi escolhido |
|---|---|
| **Chave-valor** (Redis, DynamoDB simples) | Precisamos filtrar por turma, período, status e aluno e agregar presenças. Num banco chave-valor essas consultas exigiriam índices montados à mão. |
| **Colunar** (Cassandra, HBase) | É feito para grandes volumes de escrita distribuída e consultas definidas pela chave de partição. Uma escola tem poucos milhares de documentos, e o sistema precisa de transações entre coleções e consultas flexíveis. |
| **Grafo** (Neo4j) | As relações (aluno ↔ responsável, aluno → turma) são simples e rasas. Não há travessias profundas que justifiquem um banco de grafos. |

### E o relacional?

O MVP auditado em 28/10/2026 usava SQLite (ver [Sprint README](../Documentos/Sprint/README.md)). Com o relacional, a chamada virava uma linha por aluno por dia em uma tabela de registros, e a frequência dependia de junções com alunos e turmas, que mudam com o tempo. A migração para o MongoDB ([commit `811515e`](https://github.com/Grupo-EVITUS/PI3-2026/commit/811515e) removeu o SQLite) trouxe a chamada como documento único, os snapshots históricos e as filas como documentos.

O MongoDB também cobre o que o relacional oferecia e que o projeto precisa:

- **Validação no servidor** com `$jsonSchema` em `validationLevel: strict` / `validationAction: error` ([`src/Database/Schema.php`](../../src/Database/Schema.php)).
- **Unicidade** com índices únicos, por exemplo uma chamada por turma e data.
- **Transações multi-documento** no replica set: a chamada grava sessão, ausências, auditoria, comunicações e filas de uma vez, ou nada.

---

## 2. Modelagem dos dados

### 2.1 Coleções

O nome de cada coleção está em [`src/Database/Collections.php`](../../src/Database/Collections.php) e o contrato (campos, tipos, obrigatórios e índices) em [`src/Database/Schema.php`](../../src/Database/Schema.php).

| Coleção | O que guarda | Embutidos | Referências (`ObjectId`) |
|---|---|---|---|
| `users` | Contas da equipe (AOE, Coordenação, Diretor) | — | — |
| `classes` | Turmas | — | — |
| `students` | Alunos | — | `class_id` → `classes` |
| `guardians` | Responsáveis | — | — |
| `student_guardians` | Vínculo N:N aluno ↔ responsável | — | `student_id`, `guardian_id` |
| **`attendance_sessions`** | **A chamada: uma por turma e data** | **`entries[]`** (aluno + status), **`corrections[]`** | `class_id`, `completed_by`, e `entries[].student_id` |
| `absences` | Uma ocorrência por falta | — | `student_id`, `class_id`, `attendance_session_id`, `registered_by` |
| `communications` | Cada aviso enviado a um responsável | — | `absence_id`, `guardian_id`, `retry_of_id`, `reminder_of_id` |
| `justifications` | Resposta do responsável | — | `absence_id`, `communication_id`, `guardian_id` |
| `mail_queue` | Fila de e-mail (worker) | — | `communication_id` |
| `push_queue` | Fila de notificação push | **`fallback_email`** | `communication_id`, `guardian_id` |
| `push_subscriptions` | Aparelhos Android inscritos (PWA) | — | `guardian_id` |
| `push_invites` | Convites de ativação do push | — | `guardian_id`, `created_by` |
| `password_resets` | Redefinição de senha | **`mail`** | `user_id` |
| `operation_logs` | Auditoria (somente inclusão) | — | `user_id` |
| `legacy_attendance_*` | Histórico importado do SQLite | — | — |

### 2.2 Diagrama do modelo

```mermaid
erDiagram
    classes ||--o{ students : "class_id"
    students ||--o{ student_guardians : "student_id"
    guardians ||--o{ student_guardians : "guardian_id"
    classes ||--o{ attendance_sessions : "class_id"
    attendance_sessions ||--|{ ENTRIES_embutido : "entries[]"
    attendance_sessions ||--o{ CORRECTIONS_embutido : "corrections[]"
    attendance_sessions ||--o{ absences : "attendance_session_id"
    students ||--o{ absences : "student_id"
    absences ||--o{ communications : "absence_id"
    guardians ||--o{ communications : "guardian_id"
    absences ||--o| justifications : "absence_id (único)"
    communications ||--o| mail_queue : "communication_id"
    communications ||--o| push_queue : "communication_id"
    guardians ||--o{ push_subscriptions : "guardian_id"
    users ||--o{ attendance_sessions : "completed_by"
    users ||--o{ operation_logs : "user_id"

    attendance_sessions {
        ObjectId _id
        ObjectId class_id
        string attendance_date "AAAA-MM-DD"
        string class_name "snapshot"
        string class_shift "snapshot"
        int academic_year "snapshot"
        array entries "embutido"
        string roster_hash
        string status "PROCESSANDO | CONCLUIDA"
    }
    ENTRIES_embutido {
        ObjectId student_id
        string student_name "snapshot"
        string registration_no "snapshot"
        string status "PRESENTE | AUSENTE"
    }
```

### 2.3 Quando embutimos e quando referenciamos

**Embutimos** quando o dado só faz sentido dentro do documento-pai, é lido junto com ele e tem tamanho limitado:

- **`attendance_sessions.entries[]`**: a lista de alunos com o status do dia. É sempre lida e gravada junto com a chamada, tem no máximo 1000 itens (validado em `MongoAttendance::record`) e precisa ficar **congelada** como foi registrada. Por isso guarda cópias (snapshots) do nome e da matrícula, não só o `student_id`.
- **`attendance_sessions.corrections[]`**: quando uma falta é desfeita, o motivo, o autor e o horário ficam no próprio documento da chamada ([`MongoAbsenceCancellation.php`](../../src/Database/MongoAbsenceCancellation.php), `$push` em `corrections`).
- **`push_queue.fallback_email`** e **`password_resets.mail`**: o e-mail pronto para envio vive dentro do item da fila e é apagado depois do desfecho.

**Referenciamos** (por `ObjectId`) quando a entidade tem vida própria, é atualizada separadamente ou cresce sem limite:

- **Aluno ↔ responsável** é N:N (irmãos dividem o responsável; um aluno pode ter vários). A coleção `student_guardians` evita duplicar os dados do responsável em cada aluno e tem índice único `{student_id, guardian_id}`.
- **`absences`** referencia a chamada (`attendance_session_id`) em vez de ficar embutida nela: cada falta tem seu próprio ciclo (PENDENTE → RESPONDIDA ou CANCELADA), suas comunicações e sua justificativa, e é listada sozinha na tela de ocorrências.
- **`communications`**, **`justifications`** e as **filas** são referenciadas porque crescem com o tempo (reenvios, lembretes) e são processadas por workers separados.

Referências no MongoDB não são chaves estrangeiras. A integridade é garantida pelos serviços, dentro de transações, que conferem se turma, aluno e responsável estão ativos antes de gravar (`touchActive` em [`MongoSchoolDirectory.php`](../../src/Database/MongoSchoolDirectory.php)).

### 2.4 Exemplo de documento: uma chamada

```json
{
  "_id": { "$oid": "6b1372eed2adb4be3e78dc90" },
  "class_id": { "$oid": "6b1372eed2adb4be3e78dc80" },
  "attendance_date": "2026-11-03",
  "completed_by": { "$oid": "6b1372eed2adb4be3e78dc7f" },
  "completed_at": { "$date": "2026-11-03T11:02:17Z" },
  "class_name": "6º A",
  "class_shift": "Manhã",
  "academic_year": 2026,
  "entries": [
    { "student_id": { "$oid": "6b13…dc82" }, "student_name": "Ana Souza",  "registration_no": "MAT-001", "status": "PRESENTE" },
    { "student_id": { "$oid": "6b13…dc83" }, "student_name": "Bruno Lima", "registration_no": "MAT-002", "status": "AUSENTE" },
    { "student_id": { "$oid": "6b13…dc84" }, "student_name": "Carla Dias", "registration_no": "MAT-003", "status": "PRESENTE" }
  ],
  "roster_hash": "3f1c…(SHA-256 de 64 caracteres hexadecimais)",
  "status": "CONCLUIDA"
}
```

E a ocorrência gerada pela falta do Bruno, que **referencia** a chamada:

```json
{
  "_id": { "$oid": "6b1372eed2adb4be3e78dc91" },
  "student_id": { "$oid": "6b13…dc83" },
  "class_id": { "$oid": "6b13…dc80" },
  "attendance_session_id": { "$oid": "6b1372eed2adb4be3e78dc90" },
  "absence_date": "2026-11-03",
  "status": "PENDENTE",
  "registered_by": { "$oid": "6b13…dc7f" },
  "created_at": { "$date": "2026-11-03T11:02:17Z" },
  "class_snapshot_source": "captured"
}
```

### 2.5 Tipos e convenções

- IDs e referências são `ObjectId`; instantes são `date` (BSON, UTC).
- Dias civis (`attendance_date`, `absence_date`) são texto `AAAA-MM-DD`, validado por `pattern`. Assim não há problema de fuso horário e a comparação de texto ordena as datas corretamente.
- `active` é booleano; alunos, turmas e responsáveis são **arquivados** (`active: false`), não apagados, porque o histórico os referencia.
- Tokens de links (justificativa, convite, redefinição) são guardados apenas como **hash SHA-256**.

### 2.6 Índices

Definidos em `Schema::indexes()`. Os principais:

| Índice | Para quê |
|---|---|
| `attendance_sessions {class_id, attendance_date}` **único** | Impede duas chamadas da mesma turma no mesmo dia. |
| `attendance_sessions {attendance_date: -1, status}` | Relatório de frequência por período. |
| `absences {student_id, absence_date}` **único** | Uma falta por aluno por dia. |
| `absences {status, absence_date: -1}` e `{class_id, absence_date: -1}` | Filtros da tela de ocorrências. |
| `students {registration_no}` **único parcial** (só quando é texto) | Matrícula opcional, mas sem repetição. |
| `users {email_key}` **único** | E-mail sem repetição, sem diferenciar maiúsculas. |
| `communications {token_hash}` **único** | Localiza o aviso pelo link do responsável. |
| `mail_queue` / `push_queue {status, next_attempt_at}` | O worker encontra o próximo item a enviar. |

O comando `php bin/healthcheck_mongodb.php` confere se coleções, validators e índices em produção estão iguais ao contrato.

---

## 3. CRUD na aplicação

Todas as escritas passam por serviços em `src/Database/`, chamados pelas rotas de [`src/web.php`](../../src/web.php). As escritas de negócio rodam dentro de `with_transaction` e gravam a auditoria em `operation_logs` na mesma transação.

| Operação | Onde (arquivo → método) | Tela / rota | Comando MongoDB |
|---|---|---|---|
| **Create** turma, aluno, responsável | `MongoSchoolDirectory::createClass`, `createStudent`, `createGuardian` | `/cadastros` | `insertOne` em `classes`, `students`, `guardians`, `student_guardians` |
| **Create** chamada + faltas + avisos | `MongoAttendance::record` | `/chamada` | `insertOne` em `attendance_sessions`, `absences`, `communications`, `mail_queue`/`push_queue`, `operation_logs` (uma transação) |
| **Create** justificativa | `MongoJustification::submit` | `/justificar/{token}` | `insertOne` em `justifications` |
| **Read** login | `MongoUserAuthenticator` | `/login` | `findOne` por `email_key` e `active: true` |
| **Read** ocorrências com filtros | `MongoOccurrences::list`, `detail` | `/ocorrencias`, `/ausencias/{id}` | `find` com filtro por status, turma, aluno e período; `$in`; `aggregate` |
| **Read** funcionários com busca | `MongoStaffDirectory::list` | `/funcionarios` | `find` com `$or` em nome/e-mail, projeção sem `password_hash` |
| **Read** frequência | `MongoFrequencyReport::report` | `/frequencia` | `find` em `attendance_sessions` com filtro em `entries.student_id` |
| **Update** cadastros | `MongoSchoolDirectory::updateClass`, `updateStudent`, `updateGuardian` | `/cadastros` | `updateOne` com `$set` |
| **Update** ausência respondida | `MongoJustification::submit` | `/justificar/{token}` | `updateOne` `status: PENDENTE → RESPONDIDA` |
| **Update** desfazer falta | `MongoAbsenceCancellation::cancel` | `/ausencias/{id}` | `updateOne` com `$set` em `entries.N.status` + `$push` em `corrections` |
| **Update** fila (worker) | `MongoMailQueue::process`, `MongoPushQueue` | `bin/process_*_queue_mongodb.php` | `findOneAndUpdate` para reivindicar; `$inc` em `attempts` |
| **Delete** vínculo aluno ↔ responsável | `MongoSchoolDirectory::updateGuardian` | `/cadastros` | `deleteMany` em `student_guardians` |
| **Delete lógico** turma, aluno, responsável | `MongoSchoolDirectory::archive` | `/cadastros` | `updateOne` `$set: {active: false}` |

**Por que a exclusão de alunos é lógica?** As chamadas, faltas e justificativas antigas referenciam o aluno. Apagar o documento deixaria referências quebradas e mudaria a frequência do passado. A remoção física fica para o que não tem histórico, como os vínculos aluno ↔ responsável.

### Demonstração isolada (mongosh)

O script [`demo_crud_agregacao.mongosh.js`](demo_crud_agregacao.mongosh.js) roda **todo o CRUD e as agregações** num banco descartável (`saa_demo_nosql`), com as mesmas coleções e campos da aplicação:

1. cria as coleções com `$jsonSchema` e índices;
2. **Create**: `insertMany` de turmas, alunos e responsáveis; chamadas com `entries[]` embutido; mostra o servidor **recusando** um documento inválido (código 121) e uma chamada duplicada (código 11000);
3. **Read**: `find` com projeção e ordenação, `$elemMatch` dentro do array embutido e `explain()` mostrando o uso do índice;
4. **Update**: `$set`, operador posicional `entries.$.status` e `$push`;
5. **Delete**: `deleteOne` do vínculo e arquivamento lógico;
6. **Agregações** (próxima seção).

A saída real de uma execução no MongoDB 7.0.48 está em [`saida_demo.txt`](saida_demo.txt).

---

## 4. Agregações e consultas elaboradas

### 4.1 Na aplicação

**Contagem de comunicações por ocorrência** — [`MongoOccurrences::list`](../../src/Database/MongoOccurrences.php) (tela `/ocorrencias`):

```php
$this->database->communications->aggregate([
    ['$match' => ['absence_id' => ['$in' => $absenceIds]]],
    ['$group' => [
        '_id' => '$absence_id',
        'total'       => ['$sum' => ['$cond' => [$isCorrection, 0, 1]]],
        'corrections' => ['$sum' => ['$cond' => [$isCorrection, 1, 0]]],
        'failed'      => ['$sum' => ['$cond' => [
            ['$and' => [['$eq' => ['$status', 'FALHA']],
                        ['$eq' => [['$type' => '$retried_at'], 'missing']]]], 1, 0]]],
    ]],
]);
```

Em uma ida ao banco, agrupa as comunicações das até 200 ausências listadas e conta avisos, correções e falhas ainda não reenviadas.

**Aparelhos ativos por responsável** — [`MongoPushSubscriptions::activeCounts`](../../src/Database/MongoPushSubscriptions.php): `$match` + `$group` com `$sum`.

**Frequência** — [`MongoFrequencyReport::report`](../../src/Database/MongoFrequencyReport.php): busca as chamadas `CONCLUIDA` do período (índice `attendance_date_status`), com filtro opcional dentro do array embutido (`entries.student_id`), e soma presenças e ausências por chamada, turma e aluno. A regra de cores é: verde a partir de 90%, amarelo de 85% a menos de 90%, vermelho abaixo de 85%.

**Busca de funcionários** — [`MongoStaffDirectory::list`](../../src/Database/MongoStaffDirectory.php): `$or` entre nome e e-mail, combinado com perfil e situação, com o texto do usuário escapado (nunca interpretado como expressão regular) e projeção que nunca devolve o hash da senha.

### 4.2 No script de demonstração

A mesma regra da frequência escrita como **pipeline de agregação**:

```js
db.attendance_sessions.aggregate([
  { $match: { status: 'CONCLUIDA', attendance_date: { $gte: '2026-11-01', $lte: '2026-11-30' } } },
  { $unwind: '$entries' },                                   // um documento por aluno da chamada
  { $group: {
      _id: { turma: '$class_id', nome: '$class_name' },
      chamadas:  { $addToSet: '$_id' },
      presencas: { $sum: { $cond: [{ $eq: ['$entries.status', 'PRESENTE'] }, 1, 0] } },
      ausencias: { $sum: { $cond: [{ $eq: ['$entries.status', 'AUSENTE'] }, 1, 0] } } } },
  { $project: { _id: 0, turma: '$_id.nome', chamadas: { $size: '$chamadas' }, presencas: 1, ausencias: 1,
      taxa: { $divide: [{ $trunc: { $multiply: [1000,
              { $divide: ['$presencas', { $add: ['$presencas', '$ausencias'] }] }] } }, 10] } } },
  { $addFields: { faixa: { $switch: { branches: [
      { case: { $gte: ['$taxa', 90] }, then: 'verde' },
      { case: { $gte: ['$taxa', 85] }, then: 'amarelo' } ], default: 'vermelho' } } } },
  { $sort: { turma: 1 } }
])
```

Resultado da execução:

```text
[ { turma: '6º A', chamadas: 3, presencas: 7, ausencias: 2, taxa: 77.7, faixa: 'vermelho' },
  { turma: '7º B', chamadas: 2, presencas: 3, ausencias: 1, taxa: 75,   faixa: 'vermelho' } ]
```

O script também traz:

- **Painel de ocorrências com `$lookup`**: junta `absences` com `students`, `communications` e `justifications` e usa `$filter` para contar falhas;
- **Ranking de faltas por aluno**: `$match` (sem as canceladas) → `$group` com `$push` das datas → `$lookup` → `$sort` → `$limit`.

---

## 5. Como a aplicação se conecta ao MongoDB

1. **Driver**: extensão PHP `mongodb` 2.5 + biblioteca `mongodb/mongodb` ([`composer.json`](../../composer.json)), carregada pelo `vendor/autoload.php` em [`src/bootstrap.php`](../../src/bootstrap.php).
2. **Configuração por variáveis de ambiente** (sem senha no código): `MONGODB_URI`, `MONGODB_DB` e o opcional `MONGODB_TIMEOUT_MS` (ver [`.env.example`](../../.env.example)).
3. **Cliente único** — [`src/Database/Mongo.php`](../../src/Database/Mongo.php):

   ```php
   $client = new Client($uri, [
       'appname' => 'saa-php',
       'serverSelectionTimeoutMS' => $timeout,
       'connectTimeoutMS' => $timeout,
   ], ['typeMap' => ['root' => 'array', 'document' => 'array', 'array' => 'array']]);
   $client->selectDatabase('admin')->command(['ping' => 1]);   // falha cedo se o banco estiver fora
   ```

   - O cliente é criado uma vez por processo e reaproveitado (`Mongo::client()`).
   - O `typeMap` devolve documentos BSON como arrays PHP.
   - Se a conexão falhar, a mensagem de erro **não** inclui a URI (que pode conter senha).
   - As rotas pegam o banco com `Mongo::database()` e passam aos serviços (`new MongoAttendance(Mongo::database())`).
4. **Transações**: exigem **replica set**. A URI usa `?replicaSet=rs0` e os serviços usam `MongoDB\with_transaction($session, fn …)`, que repete a transação em erros transitórios.
5. **Schema aplicado pela linha de comando**, nunca durante uma requisição: `php bin/init_mongodb.php` chama `Schema::apply()`, que cria as coleções com validator ou atualiza com `collMod` e cria os índices. Pode ser executado de novo sem apagar dados.
6. **Docker Compose** ([`docker-compose.saa-mongodb.yml`](../../docker-compose.saa-mongodb.yml)): o serviço `mongodb` (imagem `mongo:7.0`) sobe com `--replSet rs0` e o healthcheck inicia o replica set. O serviço `app` recebe `MONGODB_URI=mongodb://mongodb:27017/?replicaSet=rs0`, roda `init_mongodb.php` e sobe o site.

---

## 6. Instalação e execução

O passo a passo completo está no [README principal](../../README.md). Resumo:

```bash
git clone https://github.com/Grupo-EVITUS/PI3-2026.git
cd PI3-2026
docker compose -f docker-compose.saa-mongodb.yml up -d --build --wait
```

- Site: <http://127.0.0.1:8080> · Caixa de e-mail local (Mailpit): <http://127.0.0.1:8025>
- Primeira conta da Coordenação (as variáveis `INITIAL_ADMIN_NAME`, `INITIAL_ADMIN_EMAIL` e `INITIAL_ADMIN_PASSWORD` devem estar definidas no terminal):

  ```bash
  docker compose -f docker-compose.saa-mongodb.yml exec -e INITIAL_ADMIN_NAME -e INITIAL_ADMIN_EMAIL -e INITIAL_ADMIN_PASSWORD app php bin/create_initial_admin_mongodb.php
  ```

- Dados fictícios para a demonstração (banco separado `saa_demo_*`):

  ```bash
  docker compose -f docker-compose.saa-mongodb.yml exec app php bin/seed_demo_mongodb.php --target-db=saa_demo_equipe --apply
  ```

- Demonstração de CRUD e agregações direto no banco:

  ```bash
  docker compose -f docker-compose.saa-mongodb.yml exec -T mongodb sh -c 'cat > /tmp/demo.js && mongosh --quiet /tmp/demo.js' < DOC/NoSQL/demo_crud_agregacao.mongosh.js
  ```

- Ver os dados no MongoDB Compass: conecte em `mongodb://127.0.0.1:27017/?directConnection=true`.

**Testes automatizados com MongoDB 7**: [`.github/workflows/saa-mongodb-foundation.yml`](../../.github/workflows/saa-mongodb-foundation.yml) roda, a cada push, os testes de schema, transação, chamada, justificativa, ocorrências, frequência, filas e push em bancos aleatórios que são apagados ao final (pasta [`tests/Integration/Database`](../../tests/Integration/Database)).

---

## 7. Limites conhecidos

- Referências não têm integridade garantida pelo banco; ela depende dos serviços e das transações.
- O replica set de um nó do Compose serve para desenvolvimento e para habilitar transações; não oferece alta disponibilidade. O MongoDB local não tem autenticação e só escuta em `127.0.0.1`.
- O envio de e-mail é "ao menos uma vez": uma queda entre o aceite do SMTP e a confirmação no banco pode gerar reenvio.
- A frequência na aplicação soma as entradas em PHP; o pipeline equivalente está no script de demonstração.
