// SAA — demonstração de CRUD e agregações no MongoDB (Entrega Final de Banco Não Relacional)
//
// Executa num banco PRÓPRIO e descartável (saa_demo_nosql), recriado a cada execução.
// Nunca toca no banco da aplicação (saa). Os nomes de coleções e campos são os mesmos
// de src/Database/Schema.php; os validators abaixo são um recorte daquele contrato.
//
// Com o Docker Compose do projeto em execução:
//   docker compose -f docker-compose.saa-mongodb.yml exec -T mongodb sh -c 'cat > /tmp/demo.js && mongosh --quiet /tmp/demo.js' < DOC/NoSQL/demo_crud_agregacao.mongosh.js
// Com um mongosh local:
//   mongosh "mongodb://127.0.0.1:27017/?replicaSet=rs0" --quiet DOC/NoSQL/demo_crud_agregacao.mongosh.js

const DB_NAME = 'saa_demo_nosql';
const demo = db.getSiblingDB(DB_NAME);
demo.dropDatabase();

function titulo(texto) {
  print('\n==================== ' + texto + ' ====================');
}
function mostrar(rotulo, valor) {
  print('-- ' + rotulo);
  printjson(valor);
}

// ---------------------------------------------------------------------------
titulo('0. Coleções com validação ($jsonSchema) e índices');
// ---------------------------------------------------------------------------
const id = { bsonType: 'objectId' };
const texto = { bsonType: 'string' };
const dia = { bsonType: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' };

demo.createCollection('classes', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['_id', 'name', 'grade', 'academic_year', 'shift', 'active', 'created_at'],
  properties: { name: texto, grade: texto, academic_year: { bsonType: ['int', 'long'] },
    shift: { enum: ['Manhã', 'Tarde', 'Noite', 'Integral'] }, active: { bsonType: 'bool' },
    created_at: { bsonType: 'date' } } } }, validationLevel: 'strict', validationAction: 'error' });

demo.createCollection('students', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['_id', 'name', 'class_id', 'active', 'created_at'],
  properties: { name: texto, class_id: id, registration_no: { bsonType: ['string', 'null'] },
    birth_date: { bsonType: ['string', 'null'], pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
    active: { bsonType: 'bool' }, created_at: { bsonType: 'date' } } } } });

demo.createCollection('guardians', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['_id', 'name', 'email', 'relationship', 'active', 'created_at'],
  properties: { name: texto, email: texto, relationship: texto, active: { bsonType: 'bool' },
    phone: { bsonType: ['string', 'null'], pattern: '^[0-9]{10,11}$' }, created_at: { bsonType: 'date' } } } } });

demo.createCollection('student_guardians', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['_id', 'student_id', 'guardian_id'],
  properties: { student_id: id, guardian_id: id } } } });

demo.createCollection('attendance_sessions', { validator: { $jsonSchema: {
  bsonType: 'object',
  required: ['_id', 'class_id', 'attendance_date', 'completed_by', 'completed_at', 'class_name',
    'academic_year', 'class_shift', 'entries', 'roster_hash', 'status'],
  properties: {
    class_id: id, attendance_date: dia, class_name: texto, status: { enum: ['PROCESSANDO', 'CONCLUIDA'] },
    entries: { bsonType: 'array', minItems: 1, items: { bsonType: 'object',
      required: ['student_id', 'student_name', 'status'],
      properties: { student_id: id, student_name: texto, status: { enum: ['PRESENTE', 'AUSENTE'] } } } },
  } } } });

demo.createCollection('absences', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['_id', 'student_id', 'absence_date', 'status', 'registered_by', 'created_at'],
  properties: { student_id: id, class_id: { bsonType: ['objectId', 'null'] }, absence_date: dia,
    status: { enum: ['PENDENTE', 'RESPONDIDA', 'CANCELADA'] } } } } });

demo.createCollection('communications');
demo.createCollection('justifications');

demo.students.createIndex({ class_id: 1, active: 1 }, { name: 'students_class_active' });
demo.student_guardians.createIndex({ student_id: 1, guardian_id: 1 }, { name: 'student_guardian_unique', unique: true });
demo.attendance_sessions.createIndex({ class_id: 1, attendance_date: 1 }, { name: 'attendance_class_day_unique', unique: true });
demo.attendance_sessions.createIndex({ attendance_date: -1, status: 1 }, { name: 'attendance_date_status' });
demo.absences.createIndex({ student_id: 1, absence_date: 1 }, { name: 'absence_student_day_unique', unique: true });
demo.justifications.createIndex({ absence_id: 1 }, { name: 'justification_absence_unique', unique: true });
print('Coleções criadas: ' + demo.getCollectionNames().sort().join(', '));

// ---------------------------------------------------------------------------
titulo('1. CREATE — insertOne / insertMany');
// ---------------------------------------------------------------------------
const agora = new Date();
const aoe = new ObjectId();               // usuário da AOE que faz a chamada
const turmaA = new ObjectId();
const turmaB = new ObjectId();
demo.classes.insertMany([
  { _id: turmaA, name: '6º A', grade: '6º ano', academic_year: 2026, shift: 'Manhã', active: true, created_at: agora },
  { _id: turmaB, name: '7º B', grade: '7º ano', academic_year: 2026, shift: 'Tarde', active: true, created_at: agora },
]);

const alunos = {
  ana: new ObjectId(), bruno: new ObjectId(), carla: new ObjectId(), davi: new ObjectId(), eva: new ObjectId(),
};
demo.students.insertMany([
  { _id: alunos.ana, name: 'Ana Souza', registration_no: 'MAT-001', birth_date: '2014-03-10', class_id: turmaA, active: true, created_at: agora },
  { _id: alunos.bruno, name: 'Bruno Lima', registration_no: 'MAT-002', birth_date: null, class_id: turmaA, active: true, created_at: agora },
  { _id: alunos.carla, name: 'Carla Dias', registration_no: 'MAT-003', class_id: turmaA, active: true, created_at: agora },
  { _id: alunos.davi, name: 'Davi Rocha', registration_no: null, class_id: turmaB, active: true, created_at: agora },
  { _id: alunos.eva, name: 'Eva Martins', registration_no: 'MAT-005', class_id: turmaB, active: true, created_at: agora },
]);

const mae = new ObjectId();
const pai = new ObjectId();
demo.guardians.insertMany([
  { _id: mae, name: 'Marta Souza', email: 'marta@example.test', relationship: 'Mãe', phone: null, active: true, created_at: agora },
  { _id: pai, name: 'Paulo Rocha', email: 'paulo@example.test', relationship: 'Pai', active: true, created_at: agora },
]);
// Relação N:N aluno ↔ responsável por REFERÊNCIA (coleção de vínculo).
demo.student_guardians.insertMany([
  { _id: new ObjectId(), student_id: alunos.ana, guardian_id: mae },
  { _id: new ObjectId(), student_id: alunos.bruno, guardian_id: mae },  // irmãos com o mesmo responsável
  { _id: new ObjectId(), student_id: alunos.carla, guardian_id: mae },
  { _id: new ObjectId(), student_id: alunos.davi, guardian_id: pai },
]);

// Chamada: UM documento por turma e data, com o roster EMBUTIDO (entries[]) e snapshots.
function registrarChamada(turmaId, data, ausentes) {
  const turma = demo.classes.findOne({ _id: turmaId });
  const entries = demo.students.find({ class_id: turmaId, active: true }).sort({ _id: 1 }).toArray()
    .map((s) => ({ student_id: s._id, student_name: s.name, registration_no: s.registration_no ?? null,
      status: ausentes.some((a) => a.equals(s._id)) ? 'AUSENTE' : 'PRESENTE' }));
  const sessaoId = new ObjectId();
  demo.attendance_sessions.insertOne({
    _id: sessaoId, class_id: turmaId, attendance_date: data, completed_by: aoe, completed_at: new Date(),
    class_name: turma.name, class_shift: turma.shift, academic_year: turma.academic_year,
    entries, roster_hash: 'f'.repeat(64), status: 'CONCLUIDA',
  });
  // Cada falta vira uma ocorrência própria, que REFERENCIA a chamada de origem.
  entries.filter((e) => e.status === 'AUSENTE').forEach((e) => {
    const ausenciaId = new ObjectId();
    demo.absences.insertOne({ _id: ausenciaId, student_id: e.student_id, class_id: turmaId,
      attendance_session_id: sessaoId, absence_date: data, status: 'PENDENTE', registered_by: aoe,
      created_at: new Date(), class_snapshot_source: 'captured' });
    demo.student_guardians.find({ student_id: e.student_id }).forEach((v) => {
      demo.communications.insertOne({ _id: new ObjectId(), absence_id: ausenciaId, guardian_id: v.guardian_id,
        email_to: demo.guardians.findOne({ _id: v.guardian_id }).email, token_hash: new ObjectId().toString(),
        status: 'ENVIADO', channel: 'EMAIL', created_at: new Date() });
    });
  });
  return sessaoId;
}
const chamada1 = registrarChamada(turmaA, '2026-11-03', [alunos.bruno]);
registrarChamada(turmaA, '2026-11-04', [alunos.bruno, alunos.carla]);
registrarChamada(turmaA, '2026-11-05', []);
registrarChamada(turmaB, '2026-11-03', [alunos.davi]);
registrarChamada(turmaB, '2026-11-04', []);
print('Chamadas: ' + demo.attendance_sessions.countDocuments() + ' | ausências: ' + demo.absences.countDocuments()
  + ' | comunicações: ' + demo.communications.countDocuments());

mostrar('Validação: documento inválido é recusado pelo servidor', (() => {
  try {
    demo.students.insertOne({ name: 'Sem turma', active: 'sim', created_at: agora });
    return 'ERRO: deveria ter sido recusado';
  } catch (e) { return { recusado: true, code: e.code, motivo: e.errmsg || e.message }; }
})());

mostrar('Índice único: segunda chamada para a mesma turma e data é recusada', (() => {
  try { registrarChamada(turmaA, '2026-11-03', []); return 'ERRO: deveria ter sido recusado'; }
  catch (e) { return { recusado: true, code: e.code }; }
})());

// ---------------------------------------------------------------------------
titulo('2. READ — find, projeção, filtro em array embutido');
// ---------------------------------------------------------------------------
mostrar('Alunos ativos do 6º A (usa o índice students_class_active)',
  demo.students.find({ class_id: turmaA, active: true }, { _id: 0, name: 1, registration_no: 1 }).sort({ name: 1 }).toArray());

mostrar('Documento completo de uma chamada (roster embutido)',
  demo.attendance_sessions.findOne({ _id: chamada1 }, { _id: 0, class_name: 1, attendance_date: 1, status: 1, entries: 1 }));

mostrar('Chamadas em que Bruno faltou (consulta dentro do array com $elemMatch)',
  demo.attendance_sessions.find(
    { entries: { $elemMatch: { student_id: alunos.bruno, status: 'AUSENTE' } } },
    { _id: 0, class_name: 1, attendance_date: 1 }).sort({ attendance_date: 1 }).toArray());

mostrar('Ausências pendentes entre 03 e 04/11, mais recentes primeiro',
  demo.absences.find({ status: 'PENDENTE', absence_date: { $gte: '2026-11-03', $lte: '2026-11-04' } },
    { _id: 0, absence_date: 1, status: 1 }).sort({ absence_date: -1 }).toArray());

const plano = demo.attendance_sessions.find({ class_id: turmaA, attendance_date: '2026-11-04' }).explain('queryPlanner');
mostrar('explain(): a busca por turma+data usa o índice', JSON.stringify(plano.queryPlanner.winningPlan).match(/attendance_class_day_unique/) ? 'IXSCAN attendance_class_day_unique' : plano.queryPlanner.winningPlan);

// ---------------------------------------------------------------------------
titulo('3. UPDATE — $set, $push e atualização posicional');
// ---------------------------------------------------------------------------
mostrar('Responsável ganha telefone ($set)',
  demo.guardians.updateOne({ _id: mae }, { $set: { phone: '11912345678' } }));

const ausenciaCarla = demo.absences.findOne({ student_id: alunos.carla, absence_date: '2026-11-04' });
demo.justifications.insertOne({ _id: new ObjectId(), absence_id: ausenciaCarla._id, guardian_id: mae,
  communication_id: new ObjectId(), reason: 'CONSULTA_MEDICA', explanation: 'Consulta marcada.', submitted_at: new Date() });
mostrar('Justificativa recebida: ausência passa a RESPONDIDA',
  demo.absences.updateOne({ _id: ausenciaCarla._id, status: 'PENDENTE' }, { $set: { status: 'RESPONDIDA' } }));

// Falta registrada por engano: altera o item do array embutido e registra a correção no próprio documento.
const ausenciaBruno = demo.absences.findOne({ student_id: alunos.bruno, absence_date: '2026-11-03' });
mostrar('Desfazer falta: entries.$.status → PRESENTE e $push em corrections',
  demo.attendance_sessions.updateOne(
    { _id: chamada1, entries: { $elemMatch: { student_id: alunos.bruno, status: 'AUSENTE' } } },
    { $set: { 'entries.$.status': 'PRESENTE' },
      $push: { corrections: { student_id: alunos.bruno, absence_id: ausenciaBruno._id, from: 'AUSENTE',
        to: 'PRESENTE', by: aoe, at: new Date(), reason: 'Aluno chegou atrasado.' } } }));
demo.absences.updateOne({ _id: ausenciaBruno._id },
  { $set: { status: 'CANCELADA', cancelled_at: new Date(), cancelled_by: aoe, cancel_reason: 'Aluno chegou atrasado.' } });
mostrar('Chamada após a correção', demo.attendance_sessions.findOne({ _id: chamada1 },
  { _id: 0, 'entries.student_name': 1, 'entries.status': 1, 'corrections.reason': 1 }));

// ---------------------------------------------------------------------------
titulo('4. DELETE — remoção física do vínculo e arquivamento lógico');
// ---------------------------------------------------------------------------
mostrar('Remove o vínculo Bruno ↔ Marta (deleteOne)',
  demo.student_guardians.deleteOne({ student_id: alunos.bruno, guardian_id: mae }));
// Alunos, turmas e responsáveis NÃO são apagados: o histórico de chamadas os referencia.
mostrar('Arquiva a aluna Eva (exclusão lógica: active=false)',
  demo.students.updateOne({ _id: alunos.eva, active: true }, { $set: { active: false } }));
mostrar('Eva some da lista ativa, mas continua nas chamadas antigas',
  { ativos_7B: demo.students.countDocuments({ class_id: turmaB, active: true }),
    chamadas_com_Eva: demo.attendance_sessions.countDocuments({ 'entries.student_id': alunos.eva }) });

// ---------------------------------------------------------------------------
titulo('5. AGREGAÇÃO — frequência por turma ($match → $unwind → $group → $project)');
// ---------------------------------------------------------------------------
// Mesma regra de /frequencia (MongoFrequencyReport): presenças ÷ (presenças + ausências) em chamadas CONCLUIDA.
const frequenciaPorTurma = demo.attendance_sessions.aggregate([
  { $match: { status: 'CONCLUIDA', attendance_date: { $gte: '2026-11-01', $lte: '2026-11-30' } } },
  { $unwind: '$entries' },
  { $group: {
    _id: { turma: '$class_id', nome: '$class_name' },
    chamadas: { $addToSet: '$_id' },
    presencas: { $sum: { $cond: [{ $eq: ['$entries.status', 'PRESENTE'] }, 1, 0] } },
    ausencias: { $sum: { $cond: [{ $eq: ['$entries.status', 'AUSENTE'] }, 1, 0] } },
  } },
  { $project: {
    _id: 0, turma: '$_id.nome', chamadas: { $size: '$chamadas' }, presencas: 1, ausencias: 1,
    taxa: { $divide: [{ $trunc: { $multiply: [1000, { $divide: ['$presencas', { $add: ['$presencas', '$ausencias'] }] }] } }, 10] },
  } },
  { $addFields: { faixa: { $switch: { branches: [
    { case: { $gte: ['$taxa', 90] }, then: 'verde' },
    { case: { $gte: ['$taxa', 85] }, then: 'amarelo' },
  ], default: 'vermelho' } } } },
  { $sort: { turma: 1 } },
]).toArray();
mostrar('Frequência de novembro/2026 por turma', frequenciaPorTurma);

titulo('6. AGREGAÇÃO — ocorrências com $lookup (aluno, comunicações e justificativa)');
const ocorrencias = demo.absences.aggregate([
  { $match: { absence_date: { $gte: '2026-11-01', $lte: '2026-11-30' } } },
  { $sort: { absence_date: -1, _id: -1 } },
  { $lookup: { from: 'students', localField: 'student_id', foreignField: '_id', as: 'aluno' } },
  { $lookup: { from: 'communications', localField: '_id', foreignField: 'absence_id', as: 'comunicacoes' } },
  { $lookup: { from: 'justifications', localField: '_id', foreignField: 'absence_id', as: 'justificativa' } },
  { $project: {
    _id: 0, data: '$absence_date', status: 1,
    aluno: { $first: '$aluno.name' },
    comunicacoes: { $size: '$comunicacoes' },
    falhas: { $size: { $filter: { input: '$comunicacoes', cond: { $eq: ['$$this.status', 'FALHA'] } } } },
    motivo: { $ifNull: [{ $first: '$justificativa.reason' }, null] },
  } },
]).toArray();
mostrar('Painel de ocorrências', ocorrencias);

titulo('7. AGREGAÇÃO — ranking de faltas por aluno ($group + $sort + $limit)');
mostrar('Alunos com mais faltas válidas no mês', demo.absences.aggregate([
  { $match: { status: { $ne: 'CANCELADA' } } },
  { $group: { _id: '$student_id', faltas: { $sum: 1 }, datas: { $push: '$absence_date' } } },
  { $lookup: { from: 'students', localField: '_id', foreignField: '_id', as: 'aluno' } },
  { $project: { _id: 0, aluno: { $first: '$aluno.name' }, faltas: 1, datas: 1 } },
  { $sort: { faltas: -1, aluno: 1 } },
  { $limit: 3 },
]).toArray());

print('\nDemonstração concluída no banco "' + DB_NAME + '". Para remover: mongosh --eval \'db.getSiblingDB("' + DB_NAME + '").dropDatabase()\'');
