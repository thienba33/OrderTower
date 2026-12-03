<!-- SPDX-License-Identifier: Apache-2.0 -->
# Mô-đun tickets

Ticket CSKH là 1 yêu cầu của khách gắn với 1 mã đơn, theo đúng màn Chăm
sóc khách hàng đã vẽ: mỗi dòng là 1 ticket (mã ticket, mã khách, mã đơn,
loại, kênh, nội dung, trạng thái, người xử lý, giờ cập nhật, nhóm "chưa
gọi lại"). Không có endpoint xóa hay sửa nội dung: ticket đã tạo chỉ đổi
trạng thái xuôi từng bước, còn lại làm dữ liệu lịch sử.

Ticket có 2 luồng song song. Luồng cũ (Giao trễ, Đổi địa chỉ, Xác nhận
COD, Hỏi sản phẩm) đi xuôi từng bước Mới -> Đang xử lý -> Chờ khách ->
Đã đóng, không có bước duyệt. Luồng duyệt chỉ cho ticket hủy/hoàn đơn
(Hủy đơn, Hoàn hàng): ticket tạo ra đã ở "Chờ duyệt", Quản lý hoặc Quản
trị viên duyệt -> "Đã duyệt", rồi chính người duyệt bấm áp lên đơn và
đóng ticket; hoặc từ chối -> "Từ chối" (trạng thái cuối, bắt buộc có lý
do). Người tạo ticket không được tự duyệt ticket của mình. Xác nhận
thông tin không cần ticket.

- `create`: Nhân viên chăm sóc khách hàng, Quản lý hoặc Quản trị viên.
  Mã khách, mã đơn, loại, kênh, nội dung đều bắt buộc (thiếu thì 400);
  loại phải là 1 trong 6 loại, kênh phải là 1 trong 3 kênh (sai thì 400).
  Ticket luồng cũ mới luôn ở trạng thái "Mới", người xử lý mặc định
  "Chưa gán", vào nhóm "chưa gọi lại" khi loại là "Giao trễ" hoặc khi
  lúc tạo có ghi chú cần gọi lại (`needsCall: true`). Ticket hủy/hoàn
  mới vào thẳng "Chờ duyệt", không vào nhóm "chưa gọi lại". Mã đơn là
  chuỗi tự do, KHÔNG kiểm tra đơn có thật: 14 dòng mẫu tham chiếu
  DH-1015 đến DH-1058, không tồn tại trong seed đơn, nên không đặt khóa
  ngoại tới bảng orders. Người tạo lấy từ token. Lỗi lúc tạo (sai vai,
  thiếu trường) không ghi audit, giống tạo cờ hạn chế sai vai.
- `get` và `list`: mọi caller đã xác thực đều đọc được, lọc theo
  `?type=`, `?status=`, `?channel=`, `?needsCall=true|false` và tìm kiếm
  `?q=` theo mã ticket, mã khách hoặc mã đơn (khớp 1 phần, không phân
  biệt hoa thường). Kết quả xếp theo mã ticket giảm dần (mới nhất lên
  đầu).
- `kpis`: 4 KPI đầu của màn CSKH, tính từ DB lúc đọc, không lưu bền:
  "Yêu cầu mới" là số ticket ở trạng thái "Mới"; "Đang xử lý" là số
  ticket ở trạng thái "Đang xử lý"; "Chờ khách phản hồi" là số ticket ở
  trạng thái "Chờ khách"; "Đã đóng hôm nay" là số ticket đóng trong ngày
  hiện tại theo giờ Việt Nam, tính theo `closedAt`, không phải số dòng
  đang ở trạng thái "Đã đóng". KPI thứ 5 (Hoàn / trả chờ xử lý) đã nối
  API thật từ PR #59, không tính ở đây.
- `changeStatus` (PATCH /tickets/:id/status): Nhân viên chăm sóc khách
  hàng, Quản lý hoặc Quản trị viên, chỉ đi xuôi 1 bước mỗi lần ("Mới" ->
  "Đang xử lý" -> "Chờ khách" -> "Đã đóng"), không nhảy cóc, không quay
  lại. Trạng thái đích sai định dạng thì 400; sai bước hoặc sai vai thì
  409 và ghi audit `ticket.transition.denied`. Kiểm trạng thái trước,
  kiểm quyền sau, giống thứ tự ở cờ hạn chế và phân đơn. Đóng ticket thì
  ghi `closedAt` là thời điểm đóng. Ticket ở hàng chờ duyệt (Chờ duyệt/
  Đã duyệt/Từ chối) không đi qua đây mà dùng duyệt/từ chối/áp, gọi
  endpoint này thì 409 kèm hướng dẫn.
- `approve` (POST /tickets/:id/approve), `reject` (POST
  /tickets/:id/reject), `apply` (POST /tickets/:id/apply): chỉ Quản lý
  hoặc Quản trị viên (endpoint chặn bằng @Roles, service kiểm lại).
  Người tạo ticket không được tự duyệt/từ chối ticket của mình (409,
  giống hàng chờ duyệt phê duyệt); từ chối bắt buộc có lý do (400 khi
  thiếu). Duyệt xong ticket sang "Đã duyệt", ghi người quyết, thời điểm
  quyết, lý do quyết và gán người xử lý bằng username người duyệt; duyệt
  không tự đổi trạng thái đơn. Áp ticket đã duyệt thì áp trạng thái lên
  đơn rồi đóng ticket (audit `ticket.applied`): kiểm tra đơn trước khi
  chạm shipment (đơn không có thật, đã đóng, hoặc hoàn mà đơn chưa giao
  thì lỗi rõ và ticket vẫn mở ở "Đã duyệt" để xử lý tay), hủy shipment
  đang chạy nếu có, rồi áp trạng thái lên đơn bằng đường thực thi riêng
  của ticket (xem OrdersService.applyTicketDecision), cuối cùng mới đóng
  ticket. Áp lên đơn thất bại thì ticket vẫn ở "Đã duyệt", không tự
  đóng. Áp được từ mọi trạng thái chưa đóng với Hủy, chỉ từ "Đã giao"
  với Hoàn.
- Mọi sự kiện đều ghi audit với người thật lấy từ token Keycloak,
  trường orderId của audit mang mã đơn của ticket (`ticket.created`,
  `ticket.status.changed`, `ticket.approved`, `ticket.rejected`,
  `ticket.applied`), theo tiền lệ các mô đun khác dùng chung
  trường này cho mã thực thể nghiệp vụ.

## Seed dữ liệu mẫu đóng băng

Khi bảng tickets còn trống, service nạp 16 dòng mẫu từ
`data/tickets.seed.json`: 14 dòng đóng băng ngày 02/11/2026 (giữ nguyên
từng giá trị trong `apps/web/data/cskh.ts`): YC-018 đến YC-031, 4 trạng
thái, 5 loại, 3 kênh, 6 dòng "chưa gọi lại", cộng 2 dòng hàng chờ duyệt
để demo luồng duyệt/áp: YC-032 (Hủy đơn DH-1001, đơn demo đang ở "Mới
tạo") và YC-033 (Hoàn hàng LS-1016, đơn lịch sử đã giao), đều ở trạng
thái "Chờ duyệt", `needsCall: false`. Giờ cập nhật HH:MM trong tệp seed
là giờ trong ngày 02/11/2026, lúc seed chuyển thành `createdAt`/
`updatedAt` ISO; 3 dòng "Đã đóng" có `closedAt` cùng giờ đó, nên KPI
"Đã đóng hôm nay" bằng 0 cho đến khi có ticket đóng trong ngày hiện tại.
Đã có dữ liệu thì giữ nguyên, khởi động lại không nạp lại. Tệp seed sai
vẫn chặn khởi động, giống kho tồn kho. Đổi tệp seed bằng biến môi trường
`TICKETS_SEED_PATH`. Bảng mới nên không cần xóa DB trên máy đang chạy
để có dữ liệu mẫu, khác với seed lịch sử ở PR #71. Lưu ý: 2 dòng YC-032
và YC-033 chỉ xuất hiện sau khi reset DB đầy đủ (seed chỉ nạp khi bảng
còn trống); DB đã có 14 dòng cũ thì khởi động lại không nạp thêm.

## Hạn chế đã biết

- Hủy đơn theo ticket từ trạng thái đã đóng gói trở đi chưa trả hàng đã
  giữ: `InventoryService` chưa có hàm release nên `applyTicketDecision`
  có TODO ở chỗ này. Nhánh giữ hàng lúc tạo đơn đang bổ sung vòng đời
  giữ/trả/xuất; khi có hàm release thì gọi release trong cùng transaction
  áp ticket trước khi lưu đơn.
- Lịch sử liên hệ 4 dòng ở màn CSKH vẫn là dữ liệu mẫu đóng băng, chưa
  nối sang API CallLog trong đợt này (theo bản dự thảo mốc 3, mục 6):
  CallLog bắt đầu trống, nối sang thì màn sẽ hiện trống cho đến khi CSKH
  ghi nhật ký cuộc gọi thật. Quyết sau mốc 3 cùng với 3 tab còn lại của
  Telesale.
- Không có endpoint sửa nội dung hay xóa ticket. Muốn sửa nội dung thì
  thêm endpoint riêng kèm phê duyệt, giống sửa đơn đã đóng.
- Kho ticket nằm sau interface `TicketStore`. Khi chạy thật, kho là
  Postgres (`PostgresTicketStore`, bảng `tickets`, lưu bền qua
  `src/db/`); bản bộ nhớ (`InMemoryTicketStore`) chỉ dùng trong kiểm thử
  đơn vị. Số thứ tự (YC-1001...) tiếp tục từ số lớn nhất đã có trong
  kho, khởi động lại API không quay về YC-1001.
- Chưa kiểm chứng với Postgres thật và chưa gọi qua HTTP thật, chỉ mới
  trên pg-mem.
