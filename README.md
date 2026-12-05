# Crawl đáp án luyện thi

Extension Chrome Manifest V3 chạy cục bộ chỉ phục vụ mục đích nghiên cứu và thử nghiệm tính bảo mật trang web, chưa và sẽ méo bao giờ phát hành lên Chrome Web Store.
Vậy nên nếu như bạn dùng trong các trường hợp khác bạn phải hoàn toàn chịu trách nghiệm hành vi của mình

## Cài đặt

1. Mở `chrome://extensions`.
2. Bật **Developer mode**.
3. Chọn **Load unpacked** và trỏ đến thư mục này.
4. Mở trang luyện thi, bấm icon extension, rồi bấm **Start crawl**.

Extension chọn lựa chọn đầu tiên cho mỗi câu để trang hiện phần **Câu trả lời chính xác là:**, sau đó lưu câu hỏi, đáp án và URL ảnh (`imageUrl`) rồi bấm **Tiếp**. Nếu câu hỏi không có ảnh, `imageUrl` là `null`; các câu giống chữ nhưng khác ảnh vẫn được nhận diện riêng. Nút **Dừng** trong popup ngắt quá trình thủ công và giữ lại các câu đã lưu. Khi không còn nút **Tiếp**, quá trình tự kết thúc. Mở lại popup để xem kết quả; bấm **Sao chép** để lấy dữ liệu dạng mảng JavaScript. Tiền tố số như `1-` trong đáp án được bỏ đi.

## Lưu ý

Tiến độ và dữ liệu được lưu trong `chrome.storage.local`, nên popup có thể đóng trong khi extension chuyển câu. Cấu trúc trang luyện thi có thể khác nhau; nếu extension không nhận diện được câu hỏi, lựa chọn, đáp án chính xác hoặc nút **Tiếp**, popup sẽ báo câu cuối cùng đã lưu và lý do dừng.
