// SPDX-License-Identifier: Apache-2.0

// OpenAPI 3.1 cho các luồng core của OrderTower. Spec này mô tả contract
// HTTP; không thay thế validation runtime. Mọi path tương đối với server
// `/api` (global prefix của Nest).
type Schema = Record<string, unknown>;
type Operation = Record<string, unknown>;

const ref = (name: string): Schema => ({
  $ref: `#/components/schemas/${name}`,
});

const arrayOf = (schema: Schema): Schema => ({
  type: 'array',
  items: schema,
});

const object = (
  properties: Record<string, Schema> = {},
  required: string[] = [],
): Schema => ({
  type: 'object',
  properties,
  ...(required.length > 0 ? { required } : {}),
  additionalProperties: true,
});

const jsonBody = (schema: Schema): Record<string, unknown> => ({
  required: true,
  content: {
    'application/json': { schema },
  },
});

const ok = (schema?: Schema, description = 'OK'): Record<string, unknown> => ({
  '200': {
    description,
    ...(schema
      ? { content: { 'application/json': { schema } } }
      : {}),
  },
});

const errors = (): Record<string, unknown> => ({
  '400': { description: 'Dữ liệu không hợp lệ.' },
  '401': { description: 'Thiếu hoặc sai access token.' },
  '403': { description: 'Không đủ quyền.' },
  '404': { description: 'Không tìm thấy tài nguyên.' },
});

const withErrors = (responses: Record<string, unknown>): Record<string, unknown> => ({
  ...responses,
  ...errors(),
});

function op(
  tag: string,
  operationId: string,
  summary: string,
  responses: Record<string, unknown> = ok(),
  extra: Record<string, unknown> = {},
): Operation {
  return {
    tags: [tag],
    operationId,
    summary,
    responses: withErrors(responses),
    ...extra,
  };
}

function pathParam(name: string): Record<string, unknown> {
  return {
    name,
    in: 'path',
    required: true,
    schema: { type: 'string' },
  };
}

function queryParam(
  name: string,
  schema: Schema = { type: 'string' },
): Record<string, unknown> {
  return { name, in: 'query', required: false, schema };
}

const idParam = pathParam('id');
const skuParam = pathParam('sku');
const orderIdQuery = queryParam('orderId');
const limitQuery = queryParam('limit', { type: 'integer', minimum: 1, maximum: 100 });

const schemas: Record<string, Schema> = {
  Error: object(
    {
      statusCode: { type: 'integer' },
      message: { oneOf: [{ type: 'string' }, arrayOf({ type: 'string' })] },
      error: { type: 'string' },
    },
    ['statusCode', 'message'],
  ),
  OrderItem: object(
    {
      sku: { type: 'string' },
      quantity: { type: 'integer', minimum: 1 },
    },
    ['sku', 'quantity'],
  ),
  Order: object(
    {
      id: { type: 'string', example: 'DH-1001' },
      idempotencyKey: { type: 'string' },
      customer: { type: 'string' },
      phone: { type: ['string', 'null'] },
      items: arrayOf(ref('OrderItem')),
      total: { type: 'number' },
      deadline: { type: ['string', 'null'], format: 'date-time' },
      channelId: { type: ['string', 'null'] },
      customerId: { type: ['string', 'null'] },
      state: { type: 'string' },
      addressTrust: { type: ['number', 'null'] },
      addressLevel: { type: ['string', 'null'] },
      workflowInstanceId: { type: 'string' },
      history: arrayOf(object()),
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
    ['id', 'state', 'items', 'createdAt', 'updatedAt'],
  ),
  CreateOrderInput: object(
    {
      idempotencyKey: { type: 'string' },
      customer: { type: 'string' },
      phone: { type: 'string' },
      items: arrayOf(ref('OrderItem')),
      channelId: { type: 'string' },
      customerId: { type: 'string' },
      deadline: { type: 'string', format: 'date-time' },
      address: object(),
    },
    ['idempotencyKey', 'customer', 'items', 'channelId'],
  ),
  UpdateOrderInput: object({
    customer: { type: 'string' },
    phone: { type: ['string', 'null'] },
    items: arrayOf(ref('OrderItem')),
    channelId: { type: 'string' },
    customerId: { type: ['string', 'null'] },
    deadline: { type: ['string', 'null'] },
    address: object(),
    reason: { type: 'string' },
    approvalId: { type: 'string' },
  }),
  TransitionOrderInput: object(
    {
      to: { type: 'string' },
      reason: { type: 'string' },
      handling: { type: 'string' },
      returnId: { type: 'string' },
      sourceRef: { type: 'string', maxLength: 80 },
    },
    ['to'],
  ),
  InventoryItem: object(
    {
      sku: { type: 'string' },
      name: { type: 'string' },
      unit: { type: 'string' },
      unitPrice: { type: ['number', 'null'] },
      stock: { type: 'integer' },
      reserved: { type: 'integer' },
    },
    ['sku', 'name', 'unit', 'stock', 'reserved'],
  ),
  RestockInput: object(
    {
      quantity: { type: 'integer', minimum: 1, maximum: 100000 },
      reason: { type: 'string', maxLength: 200 },
    },
    ['quantity'],
  ),
  Shipment: object(
    {
      id: { type: 'string', example: 'SH-1001' },
      orderId: { type: 'string' },
      driverId: { type: ['string', 'null'] },
      vehicleId: { type: ['string', 'null'] },
      status: {
        type: 'string',
        enum: ['Chờ điều xe', 'Đang giao', 'Đã giao', 'Giao thất bại', 'Đã hủy'],
      },
      proofPhotoFileId: { type: ['string', 'null'] },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
    ['id', 'orderId', 'status'],
  ),
  CreateShipmentInput: object({ orderId: { type: 'string' } }, ['orderId']),
  DispatchShipmentInput: object(
    {
      driverId: { type: 'string' },
      vehicleId: { type: 'string' },
    },
    ['driverId', 'vehicleId'],
  ),
  DeliverShipmentInput: object(
    {
      proofPhotoFileId: { type: 'string' },
      note: { type: 'string' },
    },
    ['proofPhotoFileId'],
  ),
  FailShipmentInput: object(
    {
      reason: { type: 'string' },
    },
    ['reason'],
  ),
  Driver: object(
    {
      id: { type: 'string', example: 'TX-1001' },
      name: { type: 'string' },
      phone: { type: 'string' },
      username: { type: 'string' },
      vehicleId: { type: ['string', 'null'] },
      status: { type: 'string', enum: ['Sẵn sàng', 'Đang giao', 'Tạm nghỉ'] },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
    ['id', 'name', 'phone', 'username', 'status'],
  ),
  CreateDriverInput: object(
    {
      name: { type: 'string' },
      phone: { type: 'string' },
      username: { type: 'string' },
    },
    ['name', 'phone', 'username'],
  ),
  AssignVehicleInput: object({ vehicleId: { type: 'string' } }, ['vehicleId']),
  Vehicle: object(
    {
      id: { type: 'string', example: 'XE-1001' },
      plate: { type: 'string' },
      type: { type: 'string' },
      status: { type: 'string', enum: ['Sẵn sàng', 'Đang giao', 'Bảo trì'] },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
    ['id', 'plate', 'type', 'status'],
  ),
  CreateVehicleInput: object(
    {
      plate: { type: 'string' },
      type: { type: 'string' },
    },
    ['plate', 'type'],
  ),
  Return: object(
    {
      id: { type: 'string', example: 'TH-1001' },
      orderId: { type: 'string' },
      reason: { type: 'string' },
      status: { type: 'string', enum: ['Chờ duyệt', 'Đã duyệt', 'Từ chối', 'Đã hoàn tiền'] },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
    ['id', 'orderId', 'reason', 'status'],
  ),
  CreateReturnInput: object(
    {
      orderId: { type: 'string' },
      reason: { type: 'string' },
    },
    ['orderId', 'reason'],
  ),
  Customer: object(
    {
      id: { type: 'string' },
      name: { type: 'string' },
      phone: { type: 'string' },
    },
    ['id', 'name', 'phone'],
  ),
  CreateCustomerInput: object(
    {
      name: { type: 'string' },
      phone: { type: 'string' },
    },
    ['name', 'phone'],
  ),
  Ticket: object(
    {
      id: { type: 'string', example: 'YC-018' },
      orderId: { type: ['string', 'null'] },
      customer: { type: 'string' },
      type: { type: 'string' },
      status: { type: 'string', enum: ['Mới', 'Đang xử lý', 'Chờ khách', 'Đã đóng'] },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
    ['id', 'type', 'status'],
  ),
  CreateTicketInput: object(
    {
      orderId: { type: 'string' },
      customer: { type: 'string' },
      type: { type: 'string' },
      content: { type: 'string' },
    },
    ['type', 'content'],
  ),
  UpdateTicketStatusInput: object({ status: { type: 'string' } }, ['status']),
  Approval: object(
    {
      id: { type: 'string', example: 'AP-1001' },
      type: { type: 'string' },
      subjectId: { type: 'string' },
      reason: { type: 'string' },
      status: { type: 'string', enum: ['pending', 'approved', 'rejected'] },
      requestedBy: { type: 'string' },
      requestedAt: { type: 'string', format: 'date-time' },
      decidedBy: { type: ['string', 'null'] },
      decidedAt: { type: ['string', 'null'], format: 'date-time' },
      appliedAt: { type: ['string', 'null'], format: 'date-time' },
    },
    ['id', 'type', 'subjectId', 'status'],
  ),
  RequestApprovalInput: object(
    {
      type: { type: 'string' },
      subjectId: { type: 'string' },
      reason: { type: 'string' },
    },
    ['type', 'subjectId', 'reason'],
  ),
  AuditRecord: object(
    {
      seq: { type: 'integer' },
      at: { type: 'string', format: 'date-time' },
      actor: { type: 'string' },
      role: { type: 'string' },
      action: { type: 'string' },
      orderId: { type: 'string' },
      from: { type: ['string', 'null'] },
      to: { type: ['string', 'null'] },
      detail: { type: 'string' },
      prevHash: { type: 'string' },
      hash: { type: 'string' },
    },
    ['seq', 'action', 'orderId', 'hash'],
  ),
  FileMetadata: object(
    {
      id: { type: 'string' },
      filename: { type: 'string' },
      contentType: { type: 'string' },
      size: { type: 'integer' },
      createdAt: { type: 'string', format: 'date-time' },
    },
    ['id', 'filename', 'contentType', 'size'],
  ),
  Notification: object(
    {
      id: { type: 'integer' },
      type: { type: 'string' },
      title: { type: 'string' },
      body: { type: 'string' },
      actionHref: { type: ['string', 'null'] },
      readAt: { type: ['string', 'null'], format: 'date-time' },
      createdAt: { type: 'string', format: 'date-time' },
    },
    ['id', 'type', 'title', 'createdAt'],
  ),
  BiForecastRow: object(
    {
      sku: { type: 'string' },
      name: { type: ['string', 'null'] },
      channelId: { type: ['string', 'null'] },
      salesLast7d: { type: 'integer' },
      salesPrev7d: { type: 'integer' },
      velocityPerDay: { type: 'number' },
      forecast7d: { type: 'integer' },
      stock: { type: 'integer' },
      daysLeft: { type: ['number', 'null'] },
      status: { type: 'string', enum: ['binh-thuong', 'khong-ban'] },
    },
    ['sku', 'channelId', 'forecast7d', 'status'],
  ),
  BiAnomaly: object(
    {
      key: { type: 'string' },
      type: { type: 'string' },
      sku: { type: ['string', 'null'] },
      channelId: { type: ['string', 'null'] },
      title: { type: 'string' },
      detail: { type: 'string' },
      inputs: object(),
      referenceDate: { type: 'string' },
    },
    ['key', 'type', 'title', 'referenceDate'],
  ),
  BiRecommendation: object(
    {
      id: { type: 'string' },
      anomalyKey: { type: 'string' },
      type: { type: 'string' },
      title: { type: 'string' },
      action: { type: 'string' },
      status: { type: 'string', enum: ['Chờ duyệt', 'Đã duyệt', 'Đã từ chối'] },
      createdAt: { type: 'string', format: 'date-time' },
    },
    ['id', 'anomalyKey', 'type', 'status'],
  ),
  BiDecisionInput: object(
    {
      decision: { type: 'string', enum: ['approved', 'rejected'] },
      reason: { type: 'string' },
    },
    ['decision'],
  ),
  BiFeedbackInput: object(
    {
      correct: { type: 'boolean' },
      note: { type: 'string' },
    },
    ['correct'],
  ),
  DxScore: object(
    {
      formulaVersion: { type: 'string', enum: ['v1'] },
      referenceDate: { type: 'string' },
      computedAt: { type: 'string', format: 'date-time' },
      p: object(),
      d: object(),
      i: object(),
      h: object(),
      total: { type: 'number' },
    },
    ['formulaVersion', 'referenceDate', 'total'],
  ),
  DxScoreSnapshot: object(
    {
      id: { type: 'string' },
      formulaVersion: { type: 'string' },
      referenceDate: { type: 'string' },
      computedAt: { type: 'string', format: 'date-time' },
      p: object(),
      d: object(),
      i: object(),
      h: object(),
      total: { type: 'number' },
    },
    ['id', 'total'],
  ),
  ForecastEvaluationRow: object(
    {
      sku: { type: 'string' },
      name: { type: ['string', 'null'] },
      actual7d: { type: 'integer' },
      predicted7d: { type: 'integer' },
      error: { type: 'integer' },
      absError: { type: 'integer' },
      ape: { type: ['number', 'null'] },
    },
    ['sku', 'actual7d', 'predicted7d', 'error'],
  ),
  ForecastEvaluation: object(
    {
      formulaVersion: { type: 'string', enum: ['naive-v1'] },
      referenceDate: { type: 'string' },
      window: object(),
      overall: object(),
      rows: arrayOf(ref('ForecastEvaluationRow')),
    },
    ['formulaVersion', 'referenceDate', 'overall', 'rows'],
  ),
  AssistantQueryInput: object(
    {
      question: { type: 'string', minLength: 3, maxLength: 500 },
      conversationId: { type: 'string' },
    },
    ['question'],
  ),
  AssistantAnswer: object(
    {
      answer: { type: 'string' },
      citations: arrayOf(object()),
      mode: { type: 'string', enum: ['ai', 'rules'] },
      model: { type: ['string', 'null'] },
      provider: { type: ['string', 'null'] },
      toolsUsed: arrayOf({ type: 'string' }),
      drafts: arrayOf(object()),
      conversationId: { type: 'string' },
      generatedAt: { type: 'string', format: 'date-time' },
    },
    ['answer', 'mode', 'conversationId'],
  ),
  AssistantDraftDecisionInput: object(
    { version: { type: 'integer', minimum: 1 } },
    ['version'],
  ),
  PublicTracking: object(
    {
      orderId: { type: 'string' },
      state: { type: 'string' },
      timeline: arrayOf(object()),
    },
    ['orderId', 'state'],
  ),
};

const paths: Record<string, Record<string, Operation>> = {
  '/openapi.json': {
    get: op('System', 'getOpenApiSpec', 'OpenAPI spec của API core', ok(object()), {
      security: [],
    }),
  },
  '/health': {
    get: op('System', 'getHealth', 'Health check công khai', ok(object()), {
      security: [],
    }),
  },
  '/public/tracking': {
    get: op(
      'Public',
      'getPublicTracking',
      'Tra cứu đơn công khai bằng mã đơn + số điện thoại',
      ok(ref('PublicTracking')),
      {
        security: [],
        parameters: [
          queryParam('orderId', { type: 'string' }),
          queryParam('phone', { type: 'string' }),
        ],
      },
    ),
  },

  '/orders': {
    get: op('Orders', 'listOrders', 'Danh sách đơn', ok(arrayOf(ref('Order'))), {
      parameters: [
        queryParam('state'),
        queryParam('channelId'),
        queryParam('from'),
        queryParam('to'),
      ],
    }),
    post: op('Orders', 'createOrder', 'Tạo đơn', ok(ref('Order'), 'Created'), {
      requestBody: jsonBody(ref('CreateOrderInput')),
    }),
  },
  '/orders/{id}': {
    get: op('Orders', 'getOrder', 'Chi tiết đơn', ok(ref('Order')), {
      parameters: [idParam],
    }),
    patch: op('Orders', 'updateOrder', 'Sửa đơn', ok(ref('Order')), {
      parameters: [idParam],
      requestBody: jsonBody(ref('UpdateOrderInput')),
    }),
  },
  '/orders/{id}/transitions': {
    post: op('Orders', 'transitionOrder', 'Chuyển trạng thái đơn', ok(ref('Order')), {
      parameters: [idParam],
      requestBody: jsonBody(ref('TransitionOrderInput')),
    }),
  },
  '/orders/{id}/route-to-cskh': {
    post: op('Orders', 'routeOrderToCskh', 'Chuyển đơn về CSKH', ok(ref('Order')), {
      parameters: [idParam],
      requestBody: jsonBody(object({ reason: { type: 'string' } })),
    }),
  },
  '/orders/{id}/cancel-with-approval': {
    post: op('Orders', 'cancelOrderWithApproval', 'Huỷ đơn kèm approval', ok(ref('Order')), {
      parameters: [idParam],
      requestBody: jsonBody(object({ approvalId: { type: 'string' }, reason: { type: 'string' } })),
    }),
  },

  '/inventory': {
    get: op('Inventory', 'listInventory', 'Danh sách tồn kho', ok(arrayOf(ref('InventoryItem')))),
  },
  '/inventory/{sku}': {
    get: op('Inventory', 'getInventoryItem', 'Chi tiết SKU', ok(ref('InventoryItem')), {
      parameters: [skuParam],
    }),
  },
  '/inventory/{sku}/restock': {
    post: op('Inventory', 'restockInventory', 'Nhập thêm tồn kho', ok(ref('InventoryItem')), {
      parameters: [skuParam],
      requestBody: jsonBody(ref('RestockInput')),
    }),
  },

  '/shipments': {
    get: op('Shipments', 'listShipments', 'Danh sách chuyến giao', ok(arrayOf(ref('Shipment'))), {
      parameters: [orderIdQuery, queryParam('status')],
    }),
    post: op('Shipments', 'createShipment', 'Tạo chuyến giao', ok(ref('Shipment'), 'Created'), {
      requestBody: jsonBody(ref('CreateShipmentInput')),
    }),
  },
  '/shipments/{id}': {
    get: op('Shipments', 'getShipment', 'Chi tiết chuyến giao', ok(ref('Shipment')), {
      parameters: [idParam],
    }),
  },
  '/shipments/{id}/dispatch': {
    post: op('Shipments', 'dispatchShipment', 'Điều xe', ok(ref('Shipment')), {
      parameters: [idParam],
      requestBody: jsonBody(ref('DispatchShipmentInput')),
    }),
  },
  '/shipments/{id}/deliver': {
    post: op('Shipments', 'deliverShipment', 'Xác nhận giao hàng', ok(ref('Shipment')), {
      parameters: [idParam],
      requestBody: jsonBody(ref('DeliverShipmentInput')),
    }),
  },
  '/shipments/{id}/fail': {
    post: op('Shipments', 'failShipment', 'Báo giao thất bại', ok(ref('Shipment')), {
      parameters: [idParam],
      requestBody: jsonBody(ref('FailShipmentInput')),
    }),
  },
  '/shipments/{id}/cancel': {
    post: op('Shipments', 'cancelShipment', 'Huỷ chuyến giao', ok(ref('Shipment')), {
      parameters: [idParam],
    }),
  },

  '/drivers': {
    get: op('Drivers', 'listDrivers', 'Danh sách tài xế', ok(arrayOf(ref('Driver'))), {
      parameters: [queryParam('status')],
    }),
    post: op('Drivers', 'createDriver', 'Tạo tài xế', ok(ref('Driver'), 'Created'), {
      requestBody: jsonBody(ref('CreateDriverInput')),
    }),
  },
  '/drivers/me': {
    get: op('Drivers', 'getMyDriverProfile', 'Hồ sơ tài xế của caller', ok(ref('Driver'))),
  },
  '/drivers/{id}': {
    get: op('Drivers', 'getDriver', 'Chi tiết tài xế', ok(ref('Driver')), {
      parameters: [idParam],
    }),
  },
  '/drivers/{id}/assign-vehicle': {
    post: op('Drivers', 'assignDriverVehicle', 'Gán xe cho tài xế', ok(ref('Driver')), {
      parameters: [idParam],
      requestBody: jsonBody(ref('AssignVehicleInput')),
    }),
  },
  '/drivers/{id}/unassign-vehicle': {
    post: op('Drivers', 'unassignDriverVehicle', 'Bỏ xe của tài xế', ok(ref('Driver')), {
      parameters: [idParam],
    }),
  },

  '/vehicles': {
    get: op('Vehicles', 'listVehicles', 'Danh sách xe', ok(arrayOf(ref('Vehicle'))), {
      parameters: [queryParam('status')],
    }),
    post: op('Vehicles', 'createVehicle', 'Tạo xe', ok(ref('Vehicle'), 'Created'), {
      requestBody: jsonBody(ref('CreateVehicleInput')),
    }),
  },
  '/vehicles/{id}': {
    get: op('Vehicles', 'getVehicle', 'Chi tiết xe', ok(ref('Vehicle')), {
      parameters: [idParam],
    }),
  },
  '/vehicles/{id}/maintenance': {
    post: op('Vehicles', 'maintenanceVehicle', 'Chuyển xe sang bảo trì', ok(ref('Vehicle')), {
      parameters: [idParam],
    }),
  },
  '/vehicles/{id}/activate': {
    post: op('Vehicles', 'activateVehicle', 'Đưa xe về sẵn sàng', ok(ref('Vehicle')), {
      parameters: [idParam],
    }),
  },

  '/returns': {
    get: op('Returns', 'listReturns', 'Danh sách trả hàng', ok(arrayOf(ref('Return')))),
    post: op('Returns', 'createReturn', 'Tạo yêu cầu trả hàng', ok(ref('Return'), 'Created'), {
      requestBody: jsonBody(ref('CreateReturnInput')),
    }),
  },
  '/returns/{id}': {
    get: op('Returns', 'getReturn', 'Chi tiết trả hàng', ok(ref('Return')), {
      parameters: [idParam],
    }),
  },
  '/returns/{id}/approve': {
    post: op('Returns', 'approveReturn', 'Duyệt trả hàng', ok(ref('Return')), {
      parameters: [idParam],
    }),
  },
  '/returns/{id}/reject': {
    post: op('Returns', 'rejectReturn', 'Từ chối trả hàng', ok(ref('Return')), {
      parameters: [idParam],
      requestBody: jsonBody(object({ reason: { type: 'string' } }, ['reason'])),
    }),
  },
  '/returns/{id}/refund': {
    post: op('Returns', 'refundReturn', 'Hoàn tiền trả hàng', ok(ref('Return')), {
      parameters: [idParam],
    }),
  },

  '/customers': {
    get: op('Customers', 'listCustomers', 'Danh sách khách hàng', ok(arrayOf(ref('Customer')))),
    post: op('Customers', 'createCustomer', 'Tạo khách hàng', ok(ref('Customer'), 'Created'), {
      requestBody: jsonBody(ref('CreateCustomerInput')),
    }),
  },
  '/customers/{id}': {
    get: op('Customers', 'getCustomer', 'Chi tiết khách hàng', ok(ref('Customer')), {
      parameters: [idParam],
    }),
  },

  '/tickets': {
    get: op('Tickets', 'listTickets', 'Danh sách ticket', ok(arrayOf(ref('Ticket')))),
    post: op('Tickets', 'createTicket', 'Tạo ticket', ok(ref('Ticket'), 'Created'), {
      requestBody: jsonBody(ref('CreateTicketInput')),
    }),
  },
  '/tickets/kpis': {
    get: op('Tickets', 'getTicketKpis', 'KPI ticket', ok(object())),
  },
  '/tickets/{id}': {
    get: op('Tickets', 'getTicket', 'Chi tiết ticket', ok(ref('Ticket')), {
      parameters: [idParam],
    }),
  },
  '/tickets/{id}/status': {
    patch: op('Tickets', 'updateTicketStatus', 'Chuyển trạng thái ticket', ok(ref('Ticket')), {
      parameters: [idParam],
      requestBody: jsonBody(ref('UpdateTicketStatusInput')),
    }),
  },

  '/bi/forecast': {
    get: op('BI', 'getBiForecast', 'Dự báo nhu cầu 7 ngày', ok(object({ referenceDate: { type: ['string', 'null'] }, rows: arrayOf(ref('BiForecastRow')) }))),
  },
  '/bi/anomalies': {
    get: op('BI', 'getBiAnomalies', 'Bất thường và đề xuất mới', ok(object({ referenceDate: { type: ['string', 'null'] }, anomalies: arrayOf(ref('BiAnomaly')) }))),
  },
  '/bi/recommendations': {
    get: op('BI', 'listBiRecommendations', 'Danh sách đề xuất BI', ok(arrayOf(ref('BiRecommendation')))),
  },
  '/bi/recommendations/{id}': {
    get: op('BI', 'getBiRecommendation', 'Chi tiết đề xuất BI', ok(ref('BiRecommendation')), {
      parameters: [idParam],
    }),
  },
  '/bi/recommendations/{id}/decision': {
    post: op('BI', 'decideBiRecommendation', 'Duyệt/từ chối đề xuất BI', ok(ref('BiRecommendation')), {
      parameters: [idParam],
      requestBody: jsonBody(ref('BiDecisionInput')),
    }),
  },
  '/bi/recommendations/{id}/feedback': {
    post: op('BI', 'recordBiFeedback', 'Ghi phản hồi kết quả đề xuất', ok(object()), {
      parameters: [idParam],
      requestBody: jsonBody(ref('BiFeedbackInput')),
    }),
  },
  '/bi/dx-score': {
    get: op('BI', 'computeDxScore', 'Tính và lưu DX-Score', ok(ref('DxScore'))),
  },
  '/bi/dx-score/latest': {
    get: op('BI', 'getLatestDxScore', 'Snapshot DX-Score mới nhất', ok(ref('DxScoreSnapshot'))),
  },
  '/bi/dx-score/history': {
    get: op('BI', 'getDxScoreHistory', 'Lịch sử snapshot DX-Score', ok(arrayOf(ref('DxScoreSnapshot'))), {
      parameters: [limitQuery],
    }),
  },
  '/bi/evaluation': {
    get: op('BI', 'getBiEvaluation', 'Backtest dự báo naive 7 ngày', ok(ref('ForecastEvaluation'))),
  },

  '/assistant/query': {
    post: op('Assistant', 'queryAssistant', 'Hỏi Trợ lý AI', ok(ref('AssistantAnswer')), {
      requestBody: jsonBody(ref('AssistantQueryInput')),
    }),
  },
  '/assistant/conversations/{id}': {
    get: op('Assistant', 'getAssistantConversation', 'Khôi phục hội thoại', ok(object()), {
      parameters: [idParam],
    }),
  },
  '/assistant/drafts/{id}/confirm': {
    post: op('Assistant', 'confirmAssistantDraft', 'Xác nhận draft (người thật)', ok(object()), {
      parameters: [idParam],
      requestBody: jsonBody(ref('AssistantDraftDecisionInput')),
    }),
  },
  '/assistant/drafts/{id}/cancel': {
    post: op('Assistant', 'cancelAssistantDraft', 'Huỷ draft', ok(object()), {
      parameters: [idParam],
      requestBody: jsonBody(ref('AssistantDraftDecisionInput')),
    }),
  },

  '/approvals': {
    get: op('Approvals', 'listApprovals', 'Danh sách phê duyệt', ok(arrayOf(ref('Approval'))), {
      parameters: [queryParam('type'), queryParam('subjectId'), queryParam('status')],
    }),
    post: op('Approvals', 'requestApproval', 'Tạo yêu cầu phê duyệt', ok(ref('Approval'), 'Created'), {
      requestBody: jsonBody(ref('RequestApprovalInput')),
    }),
  },
  '/approvals/{id}': {
    get: op('Approvals', 'getApproval', 'Chi tiết phê duyệt', ok(ref('Approval')), {
      parameters: [idParam],
    }),
  },
  '/approvals/{id}/approve': {
    post: op('Approvals', 'approveApproval', 'Duyệt yêu cầu', ok(ref('Approval')), {
      parameters: [idParam],
      requestBody: jsonBody(object({ reason: { type: 'string' } })),
    }),
  },
  '/approvals/{id}/reject': {
    post: op('Approvals', 'rejectApproval', 'Từ chối yêu cầu', ok(ref('Approval')), {
      parameters: [idParam],
      requestBody: jsonBody(object({ reason: { type: 'string' } }, ['reason'])),
    }),
  },

  '/audit': {
    get: op('Audit', 'listAudit', 'Nhật ký audit', ok(arrayOf(ref('AuditRecord')))),
  },
  '/audit/verify': {
    get: op('Audit', 'verifyAudit', 'Kiểm tra chuỗi hash audit', ok(object())),
  },

  '/files': {
    get: op('Files', 'listFiles', 'Danh sách file', ok(arrayOf(ref('FileMetadata')))),
    post: op('Files', 'uploadFile', 'Upload file (multipart/form-data)', ok(ref('FileMetadata'), 'Created'), {
      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: object({ file: { type: 'string', format: 'binary' } }, ['file']),
          },
        },
      },
    }),
  },
  '/files/{id}': {
    get: op('Files', 'getFile', 'Metadata file', ok(ref('FileMetadata')), {
      parameters: [idParam],
    }),
  },
  '/files/{id}/content': {
    get: op('Files', 'downloadFile', 'Tải nội dung file', ok({ type: 'string', format: 'binary' }), {
      parameters: [idParam],
    }),
  },

  '/notifications': {
    get: op('Notifications', 'listNotifications', 'Thông báo của caller', ok(object()), {
      parameters: [queryParam('unreadOnly', { type: 'boolean' }), limitQuery],
    }),
  },
  '/notifications/read-all': {
    post: op('Notifications', 'markAllNotificationsRead', 'Đánh dấu tất cả đã đọc', ok(object())),
  },
  '/notifications/{id}/read': {
    post: op('Notifications', 'markNotificationRead', 'Đánh dấu một thông báo đã đọc', ok(ref('Notification')), {
      parameters: [idParam],
    }),
  },
};

export function buildCoreOpenApi(): Record<string, unknown> {
  return {
    openapi: '3.1.0',
    info: {
      title: 'OrderTower Core API',
      version: '0.1.0',
      description:
        'OpenAPI cho các luồng core của OrderTower. Xác thực bằng Bearer JWT Keycloak; endpoint công khai ghi security: []. Spec không chứa secret.',
    },
    servers: [{ url: '/api', description: 'API qua APISIX / Nest global prefix' }],
    security: [{ bearerAuth: [] }],
    tags: [
      { name: 'System' },
      { name: 'Public' },
      { name: 'Orders' },
      { name: 'Inventory' },
      { name: 'Shipments' },
      { name: 'Drivers' },
      { name: 'Vehicles' },
      { name: 'Returns' },
      { name: 'Customers' },
      { name: 'Tickets' },
      { name: 'BI' },
      { name: 'Assistant' },
      { name: 'Approvals' },
      { name: 'Audit' },
      { name: 'Files' },
      { name: 'Notifications' },
    ],
    paths,
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      schemas,
    },
  };
}
