<!-- SPDX-License-Identifier: Apache-2.0 -->
# Mô-đun restricted-flags

Cờ hạn chế là 1 đơn bị rà soát vì khách hoàn nhiều lần, theo đúng màn
Danh sách hạn chế đã vẽ: mỗi dòng là 1 đơn (mã đơn, ngày đặt, khách, SĐT,
sản phẩm, tỷ lệ hoàn 1 tháng/3 tháng, trạng thái, nguồn, số đơn 3 tháng,
kênh). Cờ gắn với đơn, không gắn trực tiếp với khách: khách vào danh sách
hạn chế khi 1 cờ của họ được duyệt (trạng thái "Hạn chế"). Không có
endpoint xóa: cờ đã tạo còn lại làm dữ liệu lịch sử, dù đã kiểm tra hay
đã hủy.

- `create`: chỉ Nhân viên chăm sóc khách hàng. Đơn phải có thật (không có
  thì 404, không ghi audit). Lý do tùy chọn. Cờ mới luôn ở trạng thái
  "Hoàn nhiều lần", nguồn luôn là "CSKH" trong bản này (2 nguồn "Hệ
  thống" và "AI cảnh báo" dành cho hệ thống gắn cờ sau, chưa có luật gắn
  cờ tự động). SĐT chụp lại từ đơn lúc tạo cờ, mã khách lấy từ đơn (đơn
  mẫu không mang customerId nên 2 trường này có thể null). Mỗi đơn tối đa
  1 cờ đang hoạt động ("Hoàn nhiều lần", "Chờ duyệt thêm" hoặc "Hạn
  chế"); đơn đã có cờ đang xử lý thì tạo thêm báo 409. Người tạo lấy từ
  token.
- `get` và `list`: mọi caller đã xác thực đều đọc được, lọc theo
  `?status=`, `?source=`, `?orderId=` và `?customerId=`. Kết quả trả về
  kèm đơn đầy đủ (`order`) và tỷ lệ hoàn của khách (`stats`, xem dưới).
- `release` ("Cho đi đơn"): chỉ Nhân viên chăm sóc khách hàng, chỉ từ
  "Hoàn nhiều lần" hoặc "Chờ duyệt thêm" sang "Đã kiểm tra". Ghi người
  quyết định và thời điểm quyết định.
- `propose-restrict` (đề xuất hạn chế): chỉ Nhân viên chăm sóc khách
  hàng, chỉ từ "Hoàn nhiều lần" sang "Chờ duyệt thêm", bắt buộc có lý do
  (thiếu thì 400). CSKH chỉ đề xuất, chưa phải quyết định cuối: đề thi
  bắt duyệt tay việc đưa khách vào danh sách hạn chế.
- `approve-restrict` (duyệt hạn chế): chỉ Quản lý hoặc Quản trị viên
  (dùng chung hằng `APPROVER_ROLES` với mô-đun phê duyệt), chỉ từ "Chờ
  duyệt thêm" sang "Hạn chế". Ghi người quyết định và thời điểm quyết
  định. Từ đây khách được tính là đang trong danh sách hạn chế.
- `reject-restrict` (từ chối hạn chế): chỉ Quản lý hoặc Quản trị viên,
  chỉ từ "Chờ duyệt thêm" sang "Đã kiểm tra", bắt buộc có lý do (thiếu
  thì 400). Ghi người quyết định và thời điểm quyết định.
- `cancel` ("Hủy đơn"): Nhân viên chăm sóc khách hàng, Quản lý hoặc Quản
  trị viên, chỉ từ "Hoàn nhiều lần" hoặc "Chờ duyệt thêm" sang "Đã hủy",
  bắt buộc có lý do (thiếu thì 400). Ghi người quyết định và thời điểm
  quyết định.
- Chuyển trạng thái sai (sai trạng thái hoặc sai quyền) thì báo 409 và
  ghi audit `restricted-flag.transition.denied`. Kiểm trạng thái trước,
  kiểm quyền sau, giống thứ tự ở phân đơn và shipment. Lỗi lúc tạo (sai
  vai, đơn đã có cờ đang xử lý) không ghi audit, giống tạo trả hàng sai.
- Mọi sự kiện đều ghi audit với người thật lấy từ token Keycloak,
  trường orderId của audit mang mã đơn (`restricted-flag.created`,
  `restricted-flag.released`, `restricted-flag.restrict-proposed`,
  `restricted-flag.restrict-approved`,
  `restricted-flag.restrict-rejected`, `restricted-flag.cancelled`),
  theo tiền lệ các mô đun khác dùng chung trường này cho mã thực thể
  nghiệp vụ.

## Tỷ lệ hoàn và ngưỡng hạn chế (stats)

`stats` tính trực tiếp lúc đọc từ đơn và trả hàng, không lưu bền:

- `return1m`: số trả hàng tạo trong 30 ngày qua của khách chia số đơn
  tạo trong 30 ngày qua của khách, nhân 100, làm tròn. 0 khi khách không
  có đơn nào trong 30 ngày qua.
- `return3m`: cùng cách tính với cửa sổ 90 ngày.
- `orders3m`: số đơn của khách tạo trong 90 ngày qua.
- `ordersTotal`: tổng số đơn của khách (mọi trạng thái, mọi thời gian).
- `returnCount`: số trả hàng của khách (mọi thời gian).
- `returnTotal`: tỷ lệ hoàn trên tổng số đơn, làm tròn.
- `notReceivedCount`: số lần giao thất bại của khách (mọi thời gian):
  mỗi lần đơn đi từ "Đang giao" về "Chờ điều xe" trong lịch sử đơn.
  Dữ liệu không phân biệt khách từ chối nhận với lỗi giao khác (lý do là
  chuỗi tự gõ) nên đếm mọi lần giao thất bại và gọi chung là "không nhận
  hàng".
- `notReceivedTotal`: tỷ lệ không nhận hàng trên tổng số đơn, làm tròn.
- `meetsThreshold` / `thresholdMet`: khách có đạt ngưỡng hạn chế không
  và ngưỡng nào đạt. Quy tắc (Sơn chốt 01/12/2026): khách phải có từ 5
  đơn trở lên (`RESTRICTED_MIN_ORDERS`) và 1 trong 2 điều đúng, tính trên
  tổng số đơn: tỷ lệ hoàn trên 70% (`RESTRICTED_RETURN_RATE_THRESHOLD`)
  hoặc tỷ lệ không nhận hàng từ 60%
  (`RESTRICTED_NOT_RECEIVED_RATE_THRESHOLD`). Ngưỡng xét trên tỷ lệ đã
  làm tròn, khớp số hiện ở màn hình. Chưa đủ ngưỡng chỉ hiện cảnh báo ở
  màn hình, người duyệt vẫn duyệt được nếu có căn cứ khác.

Cửa sổ 1 tháng/3 tháng neo theo ngày tham chiếu đóng băng của bộ dữ liệu
(hàm `referenceDateOf` của BI: ngày tạo đơn mới nhất trong số đơn đã vào
luồng, 22/11/2026 với dữ liệu mẫu), không dùng ngày thật, để số demo
không trôi theo thời gian.

Khóa nối là SĐT, không phải mã khách: đơn mẫu không mang customerId
(đơn tạo từ seed chỉ có tên khách dạng chuỗi và SĐT), nên SĐT là liên kết
thật duy nhất giữa đơn, trả hàng và cờ. Trả hàng gắn với khách qua đơn
của khách (kể cả đơn tạo trước cửa sổ); đơn gắn với khách khi SĐT trùng
khớp. Cờ của đơn không có SĐT thì `stats` toàn 0.

## "Hủy đơn" chỉ ghi quyết định trên cờ, không hủy đơn thật

Nút "Hủy đơn" ở màn danh sách hạn chế KHÔNG chuyển trạng thái đơn. Lý
do: định nghĩa luồng `order-flow.v1.json` chỉ cho hủy đơn từ "Mới tạo"
hoặc "Đã kiểm tra", và chỉ bởi vai Điều phối viên; còn màn này chỉ có
CSKH và quản lý được vào. Nối chuyển đơn vào đây sẽ hoặc đi ngược định
nghĩa luồng, hoặc báo 409 trong demo. Đơn vẫn hủy được như thường: điều
phối viên mở chi tiết đơn và hủy ở đó. Ghi chú này cũng nằm trong
`detail` của audit `restricted-flag.cancelled` để người đọc log không
hiểu nhầm.

## Chặn tạo đơn cho khách hạn chế cực đoan

Khi tạo đơn mới (POST /orders), `OrdersService.create` kiểm tra qua cổng
`ORDER_RESTRICTED_GUARD` (adapter `RestrictedGuardAdapter` đọc qua kho,
không qua service, để không tạo vòng lặp mô-đun): nếu khách (nối theo
SĐT) đang có cờ ở trạng thái "Hạn chế" VÀ có từ 7 đơn trở lên
(`RESTRICTED_BLOCK_MIN_ORDERS`) VÀ tỷ lệ hoàn trên tổng số đơn từ 90%
HOẶC tỷ lệ không nhận hàng từ 90% (`RESTRICTED_BLOCK_RATE`) thì từ chối
tạo đơn bằng 409, message tiếng Việt ghi rõ lý do và số liệu (tổng đơn,
số lần hoàn, tỷ lệ hoàn, số lần không nhận, tỷ lệ không nhận). Khách có
tỷ lệ cực đoan nhưng chưa có cờ "Hạn chế" thì vẫn tạo đơn được; cờ là
quyết định duyệt tay. Trạng thái khách không lưu riêng mà suy ra từ cờ
(xem dưới). Khi cổng không có (service dựng bằng tay trong kiểm thử,
không qua mô-đun) thì bỏ qua kiểm tra vì không có mô-đun hạn chế thì
cũng không có cờ nào để chặn.

## Mức ưu tiên trong danh sách hạn chế

Mỗi cờ có mức ưu tiên `priority` tính từ cùng số liệu và hằng số ngưỡng
chặn: đạt ngưỡng chặn (từ 7 đơn trở lên và tỷ lệ hoàn hoặc không nhận
từ 90%) thì "Cao", còn lại "Thấp". Chỉ xét số liệu, không xét trạng thái
cờ. Danh sách xếp ưu tiên Cao lên trước, trong cùng mức giữ nguyên thứ
tự của kho. Mức ưu tiên hiện ở cột "Ưu tiên" trong bảng và trong dialog
chi tiết.

## Gỡ hạn chế

Cờ ở "Hạn chế" gỡ bằng POST /restricted-flags/:id/lift-restriction:
chỉ Quản lý hoặc Quản trị viên (cùng vai duyệt vào), chỉ từ "Hạn chế"
sang "Đã kiểm tra", bắt buộc có lý do (thiếu thì 400), audit
`restricted-flag.restriction-lifted` (detail ghi lý do, actor ghi người
gỡ). Sau khi gỡ, khách không còn cờ "Hạn chế" đang hoạt động nên không
còn bị chặn tạo đơn. Trạng thái khách suy ra từ cờ nên "gỡ" chính là
chuyển cờ, không thêm trường vào Customer.

## Khách hạn chế thì đưa cho telesale liên hệ

Khi duyệt hạn chế (approveRestrict), đơn gắn cờ được đưa vào hàng chờ
CSKH ở màn Chăm sóc khách hàng (mục Chờ chia) để Điều phối viên chia
tay cho CSKH gọi giải quyết, giống luồng đơn lỗi tách: cờ duyệt xong
thì `OrdersService.routeToCskh` ghi `routedToCskhAt` lên đơn (audit
`order.routed-to-cskh`, lý do ghi rõ cờ hạn chế), đơn đã chuyển rồi thì
không chuyển lại. Chọn cách này thay vì tạo sẵn phân đơn telesale cho
CSKH đã báo cờ, vì: tạo phân đơn cần vai Điều phối viên trong khi người
duyệt là Quản lý/Quản trị viên; người báo cờ ở seed là tài khoản "seed"
không phải người thật; đơn gắn cờ thường đã kết thúc (ví dụ đã hoàn)
nên phân đơn telesale gắn vào đó không hiện được ở thẻ cuộc gọi tiếp
theo; Điều phối viên vẫn là đầu mối chia việc duy nhất. Mục Chờ chia
hiện lý do đơn vào hàng chờ: ghi chú hạn chế (tỷ lệ hoàn/không nhận)
khi đơn của khách đang bị hạn chế, "Lỗi phân tách" khi đơn lỗi tách.
Cuộc gọi xong ghi nhật ký như bình thường; từ kết quả gọi đi tới hành
động gỡ hạn chế bằng nút "Gỡ hạn chế" ở màn Danh sách hạn chế, không
nối sâu hơn.

## Hạn chế đã biết

- Khách được tính là đang trong danh sách hạn chế khi có cờ ở trạng thái
  "Hạn chế"; mô-đun Customer chưa có cờ hạn chế riêng. Chặn tạo đơn mới
  cho khách hạn chế cực đoan đã làm ở OrdersService qua cổng
  `ORDER_RESTRICTED_GUARD` (xem trên), không thêm trường vào Customer.
- Chưa có luật gắn cờ tự động: nguồn "Hệ thống" và "AI cảnh báo" chưa
  được tạo cờ nào; muốn tự động gắn cờ khi tỷ lệ hoàn vượt ngưỡng thì
  thêm 1 tác vụ quét dùng chung hàm tính tỷ lệ ở đây.
- Seed cờ mẫu: `src/seed/data/restricted-flags.seed.json` nạp 4 cờ lúc
  API khởi động, sau khi nạp xong 112 đơn lịch sử, qua đúng luồng thật
  (tạo cờ rồi đề xuất/duyệt/cho đi đơn theo trạng thái đích): HG-1001
  "Hạn chế" cho đơn của Cửa hàng tạp hóa Lâm (5 đơn, hoàn 4 lần, 80%,
  vượt ngưỡng 70%), HG-1002 "Chờ duyệt thêm" cho đơn của Quán ăn Hùng
  (5 đơn, không nhận 3 lần, 60%, đạt ngưỡng 60%), HG-1003 "Hoàn nhiều
  lần" cho đơn của Cửa hàng tạp hóa Vân (5 đơn, hoàn 2 lần, 40%, chưa
  tới ngưỡng nên chỉ theo dõi), HG-1004 "Đã kiểm tra" cho đơn của Siêu
  thị mini Thảo (5 đơn, hoàn 1 lần, 20%). Mỗi cờ tham chiếu đơn bằng
  idempotencyKey trong tệp đơn lịch sử, không ghi mã LS trực tiếp vì mã
  LS theo thứ tự nạp. Cờ chỉ nạp trên DB mới (chưa có đơn LS-): DB cũ
  đã có đơn LS- nhưng chưa có cờ thì cờ không xuất hiện cho tới khi
  reset DB.
- Kho cờ nằm sau interface `RestrictedFlagStore`. Khi chạy thật, kho là
  Postgres (`PostgresRestrictedFlagStore`, bảng `restricted_flags`, lưu
  bền qua `src/db/`); bản bộ nhớ (`InMemoryRestrictedFlagStore`) chỉ
  dùng trong kiểm thử đơn vị. Số thứ tự (HG-1001...) tiếp tục từ số lớn
  nhất đã có trong kho, khởi động lại API không quay về HG-1001.
- Chưa kiểm chứng với Postgres thật và chưa gọi qua HTTP thật, chỉ mới
  trên pg-mem.
