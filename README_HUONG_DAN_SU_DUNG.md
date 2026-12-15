# GaraPro Desktop — Phần mềm Quản lý Gara Sửa chữa Ô tô (.exe)

## 1. Vị trí file chạy phần mềm (`.exe`)
* **Bản chạy ngay tốc độ cao (Unpacked `.exe`):**
  `release/win-unpacked/GaraPro - Quan Ly Gara O To.exe`
* **Bản gộp 1 file Portable duy nhất (`.exe` — copy đi máy nào cũng chạy):**
  `release/GaraPro-QuanLyGaraOTo-1.0.0.exe`

*(Phần mềm chạy hoàn toàn Offline trên Windows, dữ liệu SQLite tự động lưu và tự động tạo bản sao lưu hàng ngày trong thư mục `TuDongSaoLuu`).*

---

## 2. Các tính năng nổi bật đã tích hợp
1. **Tiếp nhận Xe – Lệnh sửa chữa – Tiến độ xưởng (Kanban 6 bước & Danh sách)**
   * Gõ biển số tự nhận diện xe cũ & chủ xe.
   * Theo dõi trạng thái: `Mới tiếp nhận` → `Đã báo giá` → `Đang sửa chữa` → `Chờ phụ tùng` → `KCS / Chờ nghiệm thu` → `Hoàn tất & Quyết toán`.
2. **Báo giá – Quyết toán – Nghiệm thu & Thuế VAT Thông minh**
   * Cột Thuế VAT mặc định **`8%`**, nút chọn nhanh 1 chạm **`0% | 8% | 10%`**.
   * **Tự động ghi nhớ mức thuế của từng mặt hàng/công việc**: mặt hàng nào chọn `8%` thì lần sau chọn lại sẽ tự nhảy `8%`, mặt hàng `10%` sẽ tự nhảy `10%`.
   * **Gia công ngoài & Tính lãi gộp từng chiếc xe:** Ghi nhận giá vốn thuê gia công ngoài + nhà cung cấp gia công, tự tính **Lợi nhuận gộp thực tế của từng xe** = `Doanh thu thuần − Vốn phụ tùng − Vốn gia công ngoài − Hoa hồng thợ`.
   * **Sản lượng & Hoa hồng Kỹ thuật viên:** Gán thợ thực hiện trên từng dòng công (`%` hoặc `Khoán VNĐ`), tự tổng hợp bảng lương/hoa hồng cuối tháng.
   * **Xác nhận xử lý Phụ tùng cũ tháo xe** in trực tiếp lên Biên bản Nghiệm thu.
3. **Kho Phụ tùng (Xuất – Nhập – Tồn), Quy đổi Đơn vị & Kiểm kê kho**
   * Hỗ trợ quy đổi đơn vị (`1 Phuy = 200 Lít`, `1 Thùng = 12 Lít`...) và xuất số lượng lẻ thập phân (`4.2 Lít`).
   * **4 cách nhập kho hàng loạt siêu tốc:**
     1. Đọc trực tiếp file **Hóa đơn điện tử (`.xml`)** (có file mẫu test tại `Mau_Du_Lieu_Test/Mau_HoaDonDienTu_PhuTung.xml`).
     2. Tải file **Excel (`.xlsx` / `.csv`)** bảng kê đại lý (tự nhận diện & ghi nhớ cột theo từng NCC).
     3. Copy – Paste **`Ctrl + C` / `Ctrl + V`** trực tiếp từ Excel/Zalo.
     4. Tích chọn nhiều mã cùng lúc, nhân bản phiếu cũ & quét mã vạch Barcode.
   * **Nhập "nóng" xuất thẳng vào xe đang sửa:** Vừa ghi sổ nợ NCC vừa tự động đẩy phụ tùng vào Lệnh sửa chữa của xe.
   * **Kiểm kê kho:** Tách riêng tồn trên kệ và số lượng đang lắp trên xe đang sửa, in bảng đếm ẩn tồn sổ sách, nhập kết quả đếm từ Excel, duyệt cân bằng kho 1 chạm.
4. **Quản lý Công nợ Khách hàng & Nhà cung cấp (In PDF / Xuất Excel đối chiếu)**
   * Tự động ghi nhận công nợ từ Quyết toán xe, Phiếu nhập kho và Gia công ngoài.
   * Xuất file **PDF / Excel (`.xlsx`)** hoặc in **Biên bản đối chiếu công nợ** theo kỳ gửi khách hàng và nhà cung cấp.
5. **Tùy chỉnh Thông tin Gara & Tải lên Mẫu Phiếu In riêng**
   * Tải ảnh Logo Gara, ảnh Banner tiêu đề và ảnh Mã QR Ngân hàng.
   * Tùy chỉnh trực quan hoặc **Tải mẫu phiếu `.html` / `.json` riêng lên** cho cả 8 loại chứng từ với bộ biến `{{...}}` đầy đủ thông số và khung xem trước khổ A4 trực tiếp.
