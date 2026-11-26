const EVENTS: Record<string, string> = {
  'frontend.runtime.error': 'Error de JavaScript en el navegador',
  'frontend.api.request.failed': 'El navegador recibió un error al llamar a la API',
  'frontend.route.changed': 'El usuario cambió de página',
  'frontend.tools.search.completed': 'El usuario buscó herramientas',
  'frontend.performance.measurement': 'Medida de rendimiento del navegador',
  'frontend.performance.page.loaded': 'La página terminó de cargar',
  'frontend.performance.first_contentful_paint': 'Primer contenido visible en pantalla',
  'frontend.performance.largest_contentful_paint': 'El contenido principal terminó de pintarse',
  'frontend.performance.long_task': 'El navegador se quedó bloqueado más de 200 ms',
  'frontend.performance.route_transition': 'Tiempo en cambiar de página',
  'frontend.collaboration.sync.completed': 'Sincronización del dibujo colaborativo completada',
  'frontend.collaboration.reconnected': 'El dibujo colaborativo se reconectó',
  'frontend.collaboration.persist.completed': 'El dibujo colaborativo se guardó',
  'frontend.telemetry.flush.failed': 'El navegador no pudo enviar su telemetría',
  'http.request.failed': 'El backend respondió con un error de servidor (5xx)',
  'api.action.completed': 'Solicitud de escritura finalizada en la API',
  'auth.access.denied': 'Acceso denegado (sin sesión o sin permiso)',
  'auth.login.succeeded': 'Inicio de sesión correcto',
  'auth.login.failed': 'Inicio de sesión fallido',
  'auth.logout.completed': 'Cierre de sesión',
  'auth.logout.failed': 'Fallo al cerrar sesión',
  'user.created': 'Usuario creado',
  'user.updated': 'Datos del usuario modificados',
  'user.deleted': 'Usuario eliminado',
  'user.role.updated': 'Perfil de permisos del usuario cambiado',
  'user.status.updated': 'Estado del usuario cambiado',
  'user.password.reset': 'Contraseña restablecida por un administrador',
  'user.avatar.updated': 'Imagen del usuario actualizada',
  'user.profile.updated': 'Perfil personal actualizado',
  'user.password.changed': 'Contraseña del usuario cambiada',
  'user.password.recovered': 'Contraseña del usuario recuperada',
  'user.registered': 'Usuario registrado',
  'user.registration.rolled_back': 'Registro del usuario revertido',
  'user.permissions.updated': 'Excepciones de permisos del usuario modificadas',
  'role.permissions.updated': 'Permisos del perfil modificados',
  'role.profile.created': 'Perfil de permisos creado',
  'role.profile.updated': 'Perfil de permisos modificado',
  'role.profile.activated': 'Perfil de permisos activado',
  'role.profile.deactivated': 'Perfil de permisos desactivado',
  'role.profile.deleted': 'Perfil de permisos eliminado',
  'process.uncaught_exception': 'El proceso del backend lanzó una excepción no controlada',
  'process.unhandled_rejection': 'El proceso del backend tuvo una promesa rechazada sin tratar',
  'task_board.operation.completed': 'Operación en el tablero de tareas',
  'task_board.column.created': 'Lista del tablero creada',
  'task_board.column.updated': 'Lista del tablero modificada',
  'task_board.column.deleted': 'Lista del tablero eliminada',
  'task_board.column.reordered': 'Listas del tablero reordenadas',
  'task_board.label.created': 'Etiqueta del tablero creada',
  'task_board.label.updated': 'Etiqueta del tablero modificada',
  'task_board.label.deleted': 'Etiqueta del tablero eliminada',
  'task_board.task.created': 'Tarea del tablero creada',
  'task_board.task.updated': 'Tarea del tablero modificada',
  'task_board.task.moved': 'Tarea del tablero movida',
  'task_board.task.deleted': 'Tarea del tablero eliminada',
  'task_board.comment.created': 'Comentario del tablero creado',
  'task_board.comment.updated': 'Comentario del tablero modificado',
  'task_board.comment.deleted': 'Comentario del tablero eliminado',
  'task_board.attachment.created': 'Adjunto añadido a la tarea del tablero',
  'task_board.attachment.deleted': 'Adjunto eliminado de la tarea del tablero',
  'todo.operation.completed': 'Operación en la lista de tareas',
  'todo.project.created': 'Proyecto creado',
  'todo.project.updated': 'Proyecto modificado',
  'todo.project.archived': 'Proyecto archivado',
  'todo.project.restored': 'Proyecto restaurado',
  'todo.project.deleted': 'Proyecto eliminado',
  'todo.project.reordered': 'Proyectos reordenados',
  'todo.member.added': 'Miembro añadido al proyecto',
  'todo.member.removed': 'Miembro eliminado del proyecto',
  'todo.section.created': 'Sección creada',
  'todo.section.updated': 'Sección modificada',
  'todo.section.deleted': 'Sección eliminada',
  'todo.section.reordered': 'Sección reordenada',
  'todo.label.created': 'Etiqueta creada',
  'todo.label.updated': 'Etiqueta modificada',
  'todo.label.deleted': 'Etiqueta eliminada',
  'todo.item.created': 'Tarea creada',
  'todo.item.duplicated': 'Tarea duplicada',
  'todo.item.deleted': 'Tarea eliminada',
  'todo.item.updated': 'Tarea modificada',
  'todo.item.moved': 'Tarea movida',
  'todo.item.completed': 'Tarea completada',
  'todo.item.reopened': 'Tarea reabierta',
  'todo.item.archived': 'Tarea archivada',
  'todo.item.unarchived': 'Tarea desarchivada',
  'todo.item.importance.updated': 'Importancia de la tarea modificada',
  'todo.item.priority.updated': 'Prioridad de la tarea modificada',
  'todo.item.reordered': 'Tarea reordenada',
  'todo.child.created': 'Subtarea creada',
  'todo.child.updated': 'Subtarea modificada',
  'todo.child.deleted': 'Subtarea eliminada',
  'todo.comment.created': 'Comentario creado',
  'todo.comment.updated': 'Comentario modificado',
  'todo.comment.deleted': 'Comentario eliminado',
  'todo.attachment.created': 'Adjunto añadido',
  'todo.attachment.deleted': 'Adjunto eliminado de la tarea',
  'todo.reminder.created': 'Recordatorio creado',
  'todo.reminder.updated': 'Recordatorio modificado',
  'todo.reminder.deleted': 'Recordatorio eliminado',
  'workshop_storage.operation.completed': 'Operación en el almacenamiento del taller',
  'workshop.shelves.created': 'Estantería creada',
  'workshop.shelves.updated': 'Estantería modificada',
  'workshop.shelves.deleted': 'Estantería eliminada',
  'workshop.levels.created': 'Nivel creado',
  'workshop.levels.updated': 'Nivel modificado',
  'workshop.levels.deleted': 'Nivel eliminado',
  'workshop.organizers.created': 'Organizador creado',
  'workshop.organizers.updated': 'Organizador modificado',
  'workshop.organizers.deleted': 'Organizador eliminado',
  'workshop.compartments.created': 'Compartimento creado',
  'workshop.compartments.updated': 'Compartimento modificado',
  'workshop.compartments.deleted': 'Compartimento eliminado',
  'workshop.materials.created': 'Material creado',
  'workshop.materials.updated': 'Material modificado',
  'workshop.materials.deleted': 'Material eliminado',
  'workshop.materials.image.updated': 'Imagen del material actualizada',
  'workshop.category.created': 'Categoría de material creada',
  'workshop.category.deleted': 'Categoría de material eliminada',
  'tools.create.completed': 'Herramienta creada',
  'tools.update.completed': 'Herramienta modificada',
  'tools.state.completed': 'Estado de la herramienta cambiado',
  'tools.image.upload.completed': 'Imagen de herramienta subida',
  'tools.image.delete.completed': 'Imagen de herramienta eliminada',
  'tools.delete.completed': 'Herramienta eliminada',
  'tools.repair.create.completed': 'Reparación registrada',
  'tools.repair.update.completed': 'Reparación modificada',
  'tools.repair.delete.completed': 'Reparación eliminada',
  'storage.workshop.viewed': 'Consulta del almacenamiento del taller',
  'storage.workshop.searched': 'Búsqueda en el almacenamiento del taller',
  'storage.workshop.categories.viewed': 'Consulta de categorías del taller',
  'storage.boxes.viewed': 'Consulta de la lista de cajas',
  'storage.box.viewed': 'Consulta del detalle de una caja',
  'storage.boxes.searched': 'Búsqueda de cajas',
  'storage.shelf_config.viewed': 'Consulta de la configuración de estanterías',
  'websocket.connection.opened': 'Conexión WebSocket abierta',
  'websocket.connection.closed': 'Conexión WebSocket cerrada',
  'websocket.authentication.failed': 'Fallo de autenticación en una conexión WebSocket',
  'websocket.document.load.failed': 'No se pudo cargar un dibujo en la colaboración',
  'websocket.document.store.failed': 'No se pudo guardar un dibujo en la colaboración'
};

const AREAS: Record<string, string> = {
  task_board: 'Tablero de tareas', todo: 'Lista de tareas', drawing: 'Dibujo', tool: 'Herramienta', tools: 'Herramientas',
  workshop: 'Taller', storage: 'Almacenamiento', websocket: 'WebSocket', auth: 'Autenticación', frontend: 'Navegador',
  monitoring: 'Monitorización', tracing: 'Trazabilidad', session: 'Sesión', process: 'Proceso'
};

const VERBS: Record<string, string> = {
  created: 'creado', updated: 'modificado', deleted: 'eliminado', moved: 'movido', reordered: 'reordenado',
  archived: 'archivado', unarchived: 'desarchivado', restored: 'restaurado', completed: 'completado',
  reopened: 'reabierto', duplicated: 'duplicado', added: 'añadido', removed: 'quitado', accessed: 'consultado',
  viewed: 'consultado', searched: 'buscado', failed: 'fallido', opened: 'abierto', closed: 'cerrado'
};

const WORKSHOP_SUBJECTS: Record<string, string> = {
  shelves: 'una estantería', levels: 'un nivel', organizers: 'un organizador',
  compartments: 'un compartimento', materials: 'un material', categories: 'una categoría'
};

const TODO_OPERATIONS: Record<string, string> = {
  'GET ': 'consultar el resumen de tareas',
  'GET /users': 'consultar usuarios',
  'GET /projects': 'consultar proyectos', 'POST /projects': 'crear un proyecto',
  'POST /projects/reorder': 'reordenar proyectos',
  'GET /projects/:id': 'consultar un proyecto', 'PUT /projects/:id': 'modificar un proyecto',
  'DELETE /projects/:id': 'eliminar un proyecto', 'PATCH /projects/:id/archive': 'cambiar el archivo de un proyecto',
  'GET /projects/:id/members': 'consultar miembros', 'POST /projects/:id/members': 'añadir un miembro',
  'DELETE /projects/:id/members/:userId': 'eliminar un miembro',
  'GET /projects/:id/sections': 'consultar secciones', 'POST /projects/:id/sections': 'crear una sección',
  'PATCH /sections/:id': 'modificar una sección', 'DELETE /sections/:id': 'eliminar una sección',
  'PATCH /sections/:id/position': 'reordenar una sección',
  'GET /items': 'consultar tareas', 'POST /items': 'crear una tarea',
  'GET /items/:id': 'consultar una tarea', 'PUT /items/:id': 'modificar una tarea',
  'DELETE /items/:id': 'eliminar una tarea', 'PATCH /items/:id/complete': 'completar una tarea',
  'PATCH /items/:id/reopen': 'reabrir una tarea', 'PATCH /items/:id/archive': 'cambiar el archivo de una tarea',
  'PATCH /items/:id/important': 'cambiar la importancia de una tarea',
  'PATCH /items/:id/priority': 'cambiar la prioridad de una tarea', 'PATCH /items/:id/move': 'mover una tarea',
  'PATCH /items/:id/position': 'reordenar una tarea', 'POST /items/:id/duplicate': 'duplicar una tarea',
  'GET /labels': 'consultar etiquetas', 'POST /labels': 'crear una etiqueta',
  'PUT /labels/:id': 'modificar una etiqueta', 'DELETE /labels/:id': 'eliminar una etiqueta',
  'GET /items/:id/children': 'consultar subtareas', 'POST /items/:id/children': 'crear una subtarea',
  'PUT /children/:id': 'modificar una subtarea', 'DELETE /children/:id': 'eliminar una subtarea',
  'GET /items/:id/comments': 'consultar comentarios', 'POST /items/:id/comments': 'crear un comentario',
  'PUT /comments/:id': 'modificar un comentario', 'DELETE /comments/:id': 'eliminar un comentario',
  'GET /items/:id/attachments': 'consultar adjuntos', 'POST /items/:id/attachments': 'añadir un adjunto',
  'DELETE /attachments/:id': 'eliminar un adjunto',
  'GET /items/:id/reminders': 'consultar recordatorios', 'POST /items/:id/reminders': 'crear un recordatorio',
  'PUT /reminders/:id': 'modificar un recordatorio', 'DELETE /reminders/:id': 'eliminar un recordatorio',
  'GET /notifications': 'consultar notificaciones', 'PATCH /notifications/:id/read': 'marcar una notificación como leída',
  'GET /:id': 'consultar un proyecto', 'PUT /:id': 'modificar un proyecto',
  'DELETE /:id': 'eliminar un proyecto', 'PATCH /:id/archive': 'cambiar el archivo de un proyecto'
};

const BOARD_OPERATIONS: Record<string, string> = {
  'GET ': 'consultar el tablero',
  'POST /columns': 'crear una lista', 'PUT /columns/reorder': 'reordenar listas',
  'PATCH /columns/:id': 'modificar una lista', 'DELETE /columns/:id': 'eliminar una lista',
  'POST /tasks': 'crear una tarea', 'PATCH /tasks/:id': 'modificar una tarea',
  'DELETE /tasks/:id': 'eliminar una tarea', 'POST /tasks/:id/move': 'mover una tarea',
  'POST /tasks/:id/comments': 'añadir un comentario',
  'PUT /tasks/:id/comments/:commentId': 'modificar un comentario',
  'DELETE /tasks/:id/comments/:commentId': 'eliminar un comentario',
  'POST /tasks/:id/attachments': 'añadir un adjunto',
  'DELETE /tasks/:id/attachments/:attachmentId': 'eliminar un adjunto',
  'POST /labels': 'crear una etiqueta', 'PATCH /labels/:id': 'modificar una etiqueta',
  'DELETE /labels/:id': 'eliminar una etiqueta'
};

// Para un nombre no catalogado, lo descompone en «Área · elemento: acción» en vez de mostrar solo el código.
export function describeEvent(eventName: string, http?: { method: string; route: string; statusCode: number }): string {
  if (eventName === 'task_board.operation.completed' && http && http.route.startsWith('/api/task-board')) {
    const operation = BOARD_OPERATIONS[`${http.method} ${http.route.slice('/api/task-board'.length)}`];
    if (operation) return `Solicitud para ${operation} ${http.statusCode >= 400 ? 'fallida' : 'finalizada'}`;
  }
  if (eventName === 'todo.operation.completed' && http && http.route.startsWith('/api/todo-list')) {
    const operation = TODO_OPERATIONS[`${http.method} ${http.route.slice('/api/todo-list'.length)}`];
    if (operation) return `Solicitud para ${operation} ${http.statusCode >= 400 ? 'fallida' : 'finalizada'}`;
  }
  if (eventName === 'workshop_storage.operation.completed' && http) {
    const match = /^\/api\/workshop-storage\/(shelves|levels|organizers|compartments|materials|categories)(\/:id)?(\/image)?$/.exec(http.route);
    if (match) {
      const [, collection, id, image] = match;
      const verb = image && collection === 'materials' && id && http.method === 'POST' ? 'actualizar la imagen de'
        : !image && !id && http.method === 'POST' ? 'crear'
        : !image && id && http.method === 'PUT' && collection !== 'categories' ? 'modificar'
        : !image && id && http.method === 'DELETE' ? 'eliminar' : '';
      if (verb) return `Solicitud para ${verb} ${WORKSHOP_SUBJECTS[collection]} ${http.statusCode >= 400 ? 'fallida' : 'finalizada'}`;
    }
  }
  const known = EVENTS[eventName];
  if (known) return known;
  const parts = eventName.split('.');
  if (parts.length < 2) return eventName;
  const verb = VERBS[parts.at(-1)!];
  if (!verb) return eventName;
  const area = AREAS[parts[0]] ?? parts[0];
  const subject = parts.slice(1, -1).map((part) => part.replace(/_/g, ' ')).join(' ');
  return subject ? `${area}: ${subject} ${verb}` : `${area}: ${verb}`;
}
