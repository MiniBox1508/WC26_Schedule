require("dotenv").config();
const express = require("express");
const bodyParser = require("body-parser");
const request = require("request");
const moment = require("moment-timezone");
const fs = require("fs");
const path = require("path");
const CSV = require("csv-string");

const app = express().use(bodyParser.json());

// Bản đồ mã hóa Quốc kỳ (Emoji)
const flags = {
  Mexico: "🇲🇽",
  "Nam Phi": "🇿🇦",
  "Hàn Quốc": "🇰🇷",
  "CH Séc": "🇨🇿",
  Canada: "🇨🇦",
  "Bosnia & Herzegovina": "🇧🇦",
  Mỹ: "🇺🇸",
  Paraguay: "🇵🇾",
  Qatar: "🇶🇦",
  "Thụy Sĩ": "🇨🇭",
  Brazil: "🇧🇷",
  Morocco: "🇲🇦",
  Haiti: "🇭🇹",
  Scotland: "🏴󠁧󠁢󠁳󠁣󠁴󠁿",
  Australia: "🇦🇺",
  "Thổ Nhĩ Kỳ": "🇹🇷",
  Đức: "🇩🇪",
  Curaçao: "🇨🇼",
  "Hà Lan": "🇳🇱",
  "Nhật Bản": "🇯🇵",
  "Bờ Biển Ngà": "🇨🇮",
  Ecuador: "🇪🇨",
  "Thụy Điển": "🇸🇪",
  Tunisia: "🇹🇳",
  "Tây Ban Nha": "🇪🇸",
  "Cape Verde": "🇨🇻",
  Bỉ: "🇧🇪",
  "Ai Cập": "🇪🇬",
  "Saudi Arabia": "🇸🇦",
  Uruguay: "🇺🇾",
  Iran: "🇮🇷",
  "New Zealand": "🇳🇿",
  Pháp: "🇫🇷",
  Senegal: "🇸🇳",
  Iraq: "🇮🇶",
  "Na Uy": "🇳🇴",
  Argentina: "🇦🇷",
  Algeria: "🇩🇿",
  Áo: "🇦🇹",
  Jordan: "🇯🇴",
  "Bồ Đào Nha": "🇵🇹",
  "CHDC Congo": "🇨🇩",
  Anh: "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
  Croatia: "🇭🇷",
  Ghana: "🇬🇭",
  Panama: "🇵🇦",
  Uzbekistan: "🇺🇿",
  Colombia: "🇨🇴",
};

// Hàm trích xuất dữ liệu LINK KÊNH từ file link_kenh.csv
function loadChannelLinks() {
  const links = {};
  try {
    const filePath = path.join(__dirname, "link_kenh.csv");
    const fileContent = fs.readFileSync(filePath, "utf8");
    const parsedData = CSV.parse(fileContent);

    // Bỏ qua dòng tiêu đề đầu tiên, duyệt từ dòng thứ 2
    for (let i = 1; i < parsedData.length; i++) {
      const row = parsedData[i];
      if (row[0] && row[1]) {
        const channelName = row[0].trim();
        const channelUrl = row[1].trim();
        links[channelName] = channelUrl;
      }
    }
  } catch (error) {
    console.error("Lỗi khi đọc file link_kenh.csv:", error);
  }
  return links;
}

// Hàm trích xuất LỊCH THI ĐẤU từ file lich_thi_dau.csv
function loadMatchSchedule() {
  const schedule = [];
  try {
    const filePath = path.join(__dirname, "lich_thi_dau.csv");
    let fileContent = fs.readFileSync(filePath, "utf8");

    // Xử lý dòng lỗi xuống hàng bất ngờ ở vị trí "Saudi Arabia \n vs Uruguay"
    fileContent = fileContent.replace(
      /Saudi Arabia\s*\r?\n\s*vs/g,
      "Saudi Arabia vs",
    );

    const parsedData = CSV.parse(fileContent);

    // Duyệt dữ liệu bỏ qua dòng tiêu đề
    for (let i = 1; i < parsedData.length; i++) {
      const row = parsedData[i];
      // File có các cột: STT(0), Ngày(1), Giờ(2), Vòng đấu(3), Trận đấu(4), Kênh trực tiếp(5)
      if (row.length >= 6) {
        const matchTeams = row[4].trim(); // Ví dụ: "Mexico vs Nam Phi"
        let teamA = matchTeams;
        let teamB = "";

        // Tách Đội A và Đội B bằng từ khóa "vs" hoặc "vs."
        if (matchTeams.toLowerCase().includes(" vs ")) {
          const parts = matchTeams.split(/ vs /i);
          teamA = parts[0].trim();
          teamB = parts[1].trim();
        } else if (matchTeams.toLowerCase().includes(" vs")) {
          // Phòng trường hợp xuống dòng sót
          const parts = matchTeams.split(/ vs/i);
          teamA = parts[0].trim();
          teamB = parts[1].trim();
        }

        schedule.push({
          date: row[1].trim(), // Cột Ngày (DD/MM) - Sửa từ row[0] sang row[1]
          time: row[2].trim(), // Cột Giờ (HH:mm) - Sửa từ row[1] sang row[2]
          round: row[3].trim(), // Cột Vòng đấu/Bảng - Sửa từ row[2] sang row[3]
          teamA: teamA, // Đội A tách từ cột Trận đấu
          teamB: teamB, // Đội B tách từ cột Trận đấu
          channels: row[5].trim(), // Cột Kênh phát sóng - Sửa từ row[5] (giữ nguyên nhưng lấy đúng giá trị thực)
        });
      }
    }
  } catch (error) {
    console.error("Lỗi khi đọc file lich_thi_dau.csv:", error);
  }
  return schedule;
}

// Hàm định dạng hiển thị cho từng trận đấu
function formatMatch(match, channelLinks) {
  const flagA = flags[match.teamA] || "🏳️";
  const flagB = flags[match.teamB] || "🏳️";

  // Xử lý danh sách kênh từ file và sắp xếp tăng dần theo số
  const channelArray = match.channels
    .split(",")
    .map((c) => c.trim())
    .filter((c) => c);
  channelArray.sort((a, b) => {
    const numA = parseInt(a.replace(/\D/g, "")) || 0;
    const numB = parseInt(b.replace(/\D/g, "")) || 0;
    return numA - numB;
  });

  // Chèn link ẩn dạng [Tên Kênh](Link) dựa vào database link kênh vừa load
  const formattedChannels = channelArray
    .map((ch) => {
      const link = channelLinks[ch];
      return link ? `[${ch}](${link})` : ch;
    })
    .join(" | ");

  // Nếu trận đấu đặc biệt không có Đội B (ví dụ: Lễ trao giải)
  if (!match.teamB) {
    return `${match.date} ${match.time}\n${match.round}\n🏅 ${match.teamA}\n${formattedChannels}\n\n`;
  }

  return `${match.date} ${match.time}\n${match.round}\n${flagA} ${match.teamA} - ${match.teamB} ${flagB}\n${formattedChannels}\n\n`;
}

// Hàm phân mảnh tin nhắn để không vượt giới hạn kí tự và không làm vỡ cấu trúc trận đấu
function sendSplitMessages(senderPsid, matches) {
  const channelLinks = loadChannelLinks(); // Đọc link kênh realtime
  let messagesToSend = [];
  let currentMessage = "";

  matches.forEach((match) => {
    const matchString = formatMatch(match, channelLinks);
    if ((currentMessage + matchString).length > 1800) {
      messagesToSend.push(currentMessage.trim());
      currentMessage = matchString;
    } else {
      currentMessage += matchString;
    }
  });

  if (currentMessage) {
    messagesToSend.push(currentMessage.trim());
  }

  messagesToSend.forEach((msg) => {
    callSendAPI(senderPsid, { text: msg });
  });
}

// Xác thực Webhook với Facebook
app.get("/webhook", (req, res) => {
  const VERIFY_TOKEN = process.env.VERIFY_TOKEN;
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode && token) {
    if (mode === "subscribe" && token === VERIFY_TOKEN) {
      console.log("WEBHOOK_VERIFIED");
      res.status(200).send(challenge);
    } else {
      res.sendStatus(403);
    }
  }
});

// Tiếp nhận gói tin nhắn chat gửi đến
app.post("/webhook", (req, res) => {
  const body = req.body;

  if (body.object === "page") {
    body.entry.forEach((entry) => {
      const webhookEvent = entry.messaging[0];
      const senderPsid = webhookEvent.sender.id;

      if (webhookEvent.message && webhookEvent.message.text) {
        handleMessage(
          senderPsid,
          webhookEvent.message.text.trim().toLowerCase(),
        );
      }
    });
    res.status(200).send("EVENT_RECEIVED");
  } else {
    res.sendStatus(404);
  }
});

// Xử lý logic câu lệnh logic
function handleMessage(senderPsid, receivedMessage) {
  const todayStr = moment().tz("Asia/Ho_Chi_Minh").format("DD/MM");
  const tomorrowStr = moment()
    .tz("Asia/Ho_Chi_Minh")
    .add(1, "days")
    .format("DD/MM");
  const yesterdayStr = moment()
    .tz("Asia/Ho_Chi_Minh")
    .subtract(1, "days")
    .format("DD/MM");

  // Gọi hàm trích xuất dữ liệu từ file lịch thi đấu realtime
  const matchSchedule = loadMatchSchedule();
  let filteredMatches = [];

  if (receivedMessage === "today") {
    filteredMatches = matchSchedule.filter((m) => m.date === todayStr);
    if (filteredMatches.length === 0) {
      callSendAPI(senderPsid, {
        text: `Hôm nay (${todayStr}) không có trận đấu nào diễn ra.`,
      });
    } else {
      sendSplitMessages(senderPsid, filteredMatches);
    }
  } else if (receivedMessage === "tomorrow") {
    filteredMatches = matchSchedule.filter((m) => m.date === tomorrowStr);
    if (filteredMatches.length === 0) {
      callSendAPI(senderPsid, {
        text: `Ngày mai (${tomorrowStr}) không có trận đấu nào diễn ra.`,
      });
    } else {
      sendSplitMessages(senderPsid, filteredMatches);
    }
  } else if (receivedMessage === "yesterday") {
    filteredMatches = matchSchedule.filter((m) => m.date === yesterdayStr);
    if (filteredMatches.length === 0) {
      callSendAPI(senderPsid, {
        text: `Hôm qua (${yesterdayStr}) không có trận đấu nào diễn ra.`,
      });
    } else {
      sendSplitMessages(senderPsid, filteredMatches);
    }
  } else if (receivedMessage === "help") {
    const helpText =
      "Danh sách câu lệnh hỗ trợ:\n" +
      "👉 `today`: Xem lịch thi đấu các trận diễn ra trong ngày hôm nay\n" +
      "👉 `tomorrow`: Xem lịch thi đấu các trận diễn ra vào ngày mai\n" +
      "👉 `yesterday`: Xem kết quả/lịch thi đấu của ngày hôm trước";
    callSendAPI(senderPsid, { text: helpText });
  } else {
    callSendAPI(senderPsid, {
      text: "Cú pháp không hợp lệ. Vui lòng gõ `help` để xem danh sách câu lệnh.",
    });
  }
}

// Gọi API Messenger để phản hồi kết quả
function callSendAPI(senderPsid, response) {
  const PAGE_ACCESS_TOKEN = process.env.PAGE_ACCESS_TOKEN;
  const requestBody = {
    recipient: { id: senderPsid },
    message: response,
  };

  request(
    {
      uri: "https://graph.facebook.com/v17.0/me/messages",
      qs: { access_token: PAGE_ACCESS_TOKEN },
      method: "POST",
      json: requestBody,
    },
    (err, res, body) => {
      if (!err) {
        console.log("Tin nhắn đã được gửi thành công!");
      } else {
        console.error("Không thể gửi tin nhắn: " + err);
      }
    },
  );
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () =>
  console.log(`Ứng dụng Webhook đang chạy tại port ${PORT}`),
);
