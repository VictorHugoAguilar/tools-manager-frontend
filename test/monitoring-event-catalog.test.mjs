import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const compiled = await build({
  entryPoints: ['src/app/pages/monitoring/monitoring-event-catalog.ts'], bundle: true, write: false, format: 'esm', platform: 'node'
});
const { describeEvent } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);

test('catalogued, pattern-derived and unknown events are described', () => {
  assert.equal(describeEvent('frontend.api.request.failed'), 'El navegador recibió un error al llamar a la API');
  assert.equal(describeEvent('task_board.column.reordered'), 'Listas del tablero reordenadas');
  assert.equal(describeEvent('todo.item.created'), 'Tarea creada');
  assert.equal(describeEvent('algo'), 'algo');
  assert.equal(describeEvent('foo.bar.baz'), 'foo.bar.baz');
  assert.equal(describeEvent('api.action.completed'), 'Solicitud de escritura finalizada en la API');
  assert.equal(describeEvent('user.permissions.updated'), 'Excepciones de permisos del usuario modificadas');
  assert.equal(describeEvent('role.profile.activated'), 'Perfil de permisos activado');
  assert.equal(describeEvent('workshop.materials.image.updated'), 'Imagen del material actualizada');
  assert.equal(describeEvent('workshop.category.deleted'), 'Categoría de material eliminada');
  assert.equal(describeEvent('workshop_storage.operation.completed', {
    method: 'PUT', route: '/api/workshop-storage/materials/:id', statusCode: 409
  }), 'Solicitud para modificar un material fallida');
  assert.equal(describeEvent('workshop_storage.operation.completed', {
    method: 'POST', route: '/api/workshop-storage/materials/:id/image', statusCode: 200
  }), 'Solicitud para actualizar la imagen de un material finalizada');
  assert.equal(describeEvent('workshop_storage.operation.completed', {
    method: 'GET', route: '/api/workshop-storage/materials/:id', statusCode: 200
  }), 'Operación en el almacenamiento del taller');
});

test('board audit and technical operations have meaningful Spanish descriptions', () => {
  for (const [action, expected] of [
    ['task_board.column.deleted', 'Lista del tablero eliminada'],
    ['task_board.label.updated', 'Etiqueta del tablero modificada'],
    ['task_board.task.moved', 'Tarea del tablero movida'],
    ['task_board.comment.updated', 'Comentario del tablero modificado'],
    ['task_board.attachment.deleted', 'Adjunto eliminado de la tarea del tablero']
  ]) assert.equal(describeEvent(action), expected);
  assert.equal(describeEvent('task_board.operation.completed', {
    method: 'DELETE', route: '/api/task-board/tasks/:id/attachments/:attachmentId', statusCode: 204
  }), 'Solicitud para eliminar un adjunto finalizada');
  assert.equal(describeEvent('task_board.operation.completed', {
    method: 'POST', route: '/api/task-board/tasks/:id/move', statusCode: 409
  }), 'Solicitud para mover una tarea fallida');
});

test('todo audit and technical operations have meaningful Spanish descriptions', () => {
  for (const [action, expected] of [
    ['todo.item.duplicated', 'Tarea duplicada'], ['todo.item.deleted', 'Tarea eliminada'],
    ['todo.child.updated', 'Subtarea modificada'], ['todo.comment.deleted', 'Comentario eliminado'],
    ['todo.attachment.created', 'Adjunto añadido'], ['todo.reminder.created', 'Recordatorio creado'],
    ['todo.member.removed', 'Miembro eliminado del proyecto']
  ]) assert.equal(describeEvent(action), expected);
  assert.equal(describeEvent('todo.operation.completed', {
    method: 'DELETE', route: '/api/todo-list/attachments/:id', statusCode: 204
  }), 'Solicitud para eliminar un adjunto finalizada');
  assert.equal(describeEvent('todo.operation.completed', {
    method: 'PATCH', route: '/api/todo-list/items/:id/complete', statusCode: 403
  }), 'Solicitud para completar una tarea fallida');
});

test('every browser telemetry event name has a description', async () => {
  const source = await readFile('src/app/services/telemetry-buffer.ts', 'utf8');
  const names = [...source.matchAll(/'(frontend\.[a-z_.]+)'/g)].map((match) => match[1]);
  assert.ok(names.length >= 12);
  for (const name of new Set(names)) assert.notEqual(describeEvent(name), name, name);
});
