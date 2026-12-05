# Roteiro do vídeo — Entrega Final de Banco de Dados Não Relacional

**Duração alvo:** 8 a 9 minutos (limite: 5 a 10). **Formato:** gravação de tela com narração. Cada integrante apresenta um bloco.

## Antes de gravar

1. Suba o projeto: `docker compose -f docker-compose.saa-mongodb.yml up -d --build --wait`.
2. Crie a conta da Coordenação e uma da AOE (ver [README](../../README.md)) e cadastre 2 turmas com 3 alunos cada e 2 responsáveis. Também dá para usar os dados fictícios de `bin/seed_demo_mongodb.php` (ver "Dados fictícios para homologação" no README).
3. Deixe abertos: o navegador logado (<http://127.0.0.1:8080>), o Mailpit (<http://127.0.0.1:8025>), o **MongoDB Compass** conectado em `mongodb://127.0.0.1:27017/?directConnection=true`, o VS Code com o repositório e um terminal.
4. Ensaie com cronômetro. Se passar de 10 minutos, encurte o bloco 3.

## Blocos

| # | Tempo | Quem | O que mostrar | O que falar (resumo) |
|---|---|---|---|---|
| 1 | 0:00–0:45 | Integrante 1 | Tela de login do SAA e README no GitHub | Equipe, problema (controle de faltas e aviso aos responsáveis) e perfis (AOE, Coordenação, Diretor, Responsável sem conta). "Vamos mostrar como e por que usamos o MongoDB." |
| 2 | 0:45–2:00 | Integrante 1 | `DOC/NoSQL/ENTREGA_FINAL_NOSQL.md`, seção 1 | **Justificativa:** a chamada é um evento único (turma + data + todos os alunos), então cabe num documento. O histórico fica congelado com snapshots, os campos evoluem sem migração e as filas são documentos. Por que não chave-valor, colunar ou grafo. Saímos do SQLite no MVP para o MongoDB. |
| 3 | 2:00–4:00 | Integrante 2 | Diagrama Mermaid (seção 2.2), `src/Database/Schema.php` e Compass com um documento de `attendance_sessions` aberto | **Modelagem:** as coleções; **embutido** `entries[]` com snapshot do nome e do status; **referências** por `ObjectId` (`absences.attendance_session_id`, `student_guardians` N:N). Por que embutir aqui e referenciar ali. Mostrar o `$jsonSchema` e o índice único `{class_id, attendance_date}` na aba *Indexes* do Compass. |
| 4 | 4:00–5:00 | Integrante 3 | `src/Database/Mongo.php`, `.env.example`, `docker-compose.saa-mongodb.yml` | **Conexão:** URI e nome do banco por variável de ambiente, `MongoDB\Client` com timeout e `ping`, `typeMap`, replica set `rs0` para as transações e `bin/init_mongodb.php` aplicando validators e índices. |
| 5 | 5:00–7:00 | Integrante 4 | Aplicação no navegador + Compass ao lado | **CRUD ao vivo:** (C) cadastrar aluno em `/cadastros` e atualizar o Compass; (C) fazer a chamada em `/chamada` marcando um ausente e mostrar o documento criado em `attendance_sessions`, a `absences` e a `communications`; e-mail no Mailpit; (U) abrir o link e justificar, ver `absences.status` virar `RESPONDIDA`; (U) editar o telefone do responsável; (D) arquivar um aluno e mostrar `active: false`. Citar que a chamada grava tudo numa **transação**. |
| 6 | 7:00–8:30 | Integrante 5 | Terminal rodando `DOC/NoSQL/demo_crud_agregacao.mongosh.js` e tela `/frequencia` e `/ocorrencias` | **Agregação:** pipeline `$match → $unwind → $group → $project` da frequência por turma; `$lookup` do painel de ocorrências; `$group` real do código em `MongoOccurrences::list`. Mostrar a mesma taxa no gráfico de `/frequencia`. Mostrar o banco **recusando** documento inválido (121) e chamada duplicada (11000). |
| 7 | 8:30–9:00 | Integrante 1 | README do GitHub | Como instalar (um comando Docker), onde está a documentação (`DOC/NoSQL/`) e os limites conhecidos. Encerramento. |

## Comandos usados no vídeo

```bash
docker compose -f docker-compose.saa-mongodb.yml up -d --build --wait
```

```bash
docker compose -f docker-compose.saa-mongodb.yml exec -T mongodb sh -c 'cat > /tmp/demo.js && mongosh --quiet /tmp/demo.js' < DOC/NoSQL/demo_crud_agregacao.mongosh.js
```

```bash
docker compose -f docker-compose.saa-mongodb.yml exec mongodb mongosh saa --quiet --eval 'db.attendance_sessions.find({}, {class_name:1, attendance_date:1, entries:1}).sort({_id:-1}).limit(1)'
```

## Checklist de avaliação (conferir antes de enviar)

- [ ] Justificativa do modelo de documentos e comparação com os outros modelos NoSQL
- [ ] Coleções, um documento real, um embutido (`entries[]`) e uma referência (`attendance_session_id`)
- [ ] Create, Read, Update e Delete mostrados
- [ ] Pelo menos uma agregação executada com resultado na tela
- [ ] Código da conexão (`Mongo.php`) e variáveis de ambiente
- [ ] Como instalar e executar
- [ ] Duração entre 5 e 10 minutos; áudio audível; nenhum dado real de aluno nem senha na tela
- [ ] Link do vídeo (YouTube não listado ou Drive com acesso por link) colado no README e na entrega
