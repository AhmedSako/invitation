// Vercel entry point: export the Express app; Vercel serves /public assets via its CDN.
require('dotenv').config();
const express = require('express');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const cloudinary = require('cloudinary').v2;

const app = express();
app.disable('x-powered-by');

app.use(express.static(require('path').join(__dirname, 'public')));
app.use(express.json({ limit: '30kb' }));
app.use('/api/', rateLimit({ windowMs: 60 * 1000, limit: 12, standardHeaders: true, legacyHeaders: false }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype))
});

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

const whatsappConfigured = () => Boolean(
  process.env.WHATSAPP_PHONE_NUMBER_ID &&
  process.env.WHATSAPP_ACCESS_TOKEN &&
  process.env.WHATSAPP_TEMPLATE_NAME &&
  process.env.OWNER_WHATSAPP
);

async function notifyOwner(parameters) {
  if (!whatsappConfigured()) throw new Error('WhatsApp Cloud API is not configured.');
  const url = `https://graph.facebook.com/v22.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: process.env.OWNER_WHATSAPP,
      type: 'template',
      template: {
        name: process.env.WHATSAPP_TEMPLATE_NAME,
        language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'ar' },
        components: [{
          type: 'body',
          parameters: parameters.map(value => ({ type: 'text', text: String(value).slice(0, 900) }))
        }]
      }
    })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || 'WhatsApp notification failed.');
  return data;
}

function cairoTimestamp() {
  return new Date().toLocaleString('ar-EG', {
    timeZone: 'Africa/Cairo', dateStyle: 'full', timeStyle: 'short'
  });
}

app.get('/api/health', (_req, res) => res.json({ ok: true, platform: 'vercel' }));

app.post('/api/wish', async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim().slice(0, 60);
    const message = String(req.body?.message || '').trim().slice(0, 1000);
    if (!name || !message) return res.status(400).json({ error: 'الاسم والرسالة مطلوبان' });
    await notifyOwner([name, cairoTimestamp(), message]);
    return res.json({ ok: true });
  } catch (error) {
    console.error('Wish notification failed:', error.message);
    return res.status(503).json({ error: 'تعذر إرسال التهنئة. خدمة واتساب لم تُضبط بعد أو حدث خطأ.' });
  }
});

function uploadBuffer(buffer) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: 'islam-maryam-wedding', resource_type: 'image' },
      (error, result) => error ? reject(error) : resolve(result)
    );
    stream.end(buffer);
  });
}

app.post('/api/photos', (req, res) => {
  upload.single('photos')(req, res, async error => {
    if (error) {
      const message = error.code === 'LIMIT_FILE_SIZE'
        ? 'حجم الصورة أكبر من 3 ميجابايت. اختار صورة أصغر.'
        : 'تعذر قراءة الصورة. جرّب صورة JPG أو PNG أو WEBP.';
      return res.status(400).json({ error: message });
    }
    try {
      if (!req.file) return res.status(400).json({ error: 'اختار صورة واحدة في كل مرة' });
      if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
        throw new Error('Cloudinary is not configured.');
      }
      const uploaded = await uploadBuffer(req.file.buffer);
      await notifyOwner(['صورة جديدة من ضيوف الفرح', cairoTimestamp(), uploaded.secure_url]);
      return res.json({ ok: true, photos: [uploaded.secure_url] });
    } catch (uploadError) {
      console.error('Photo upload failed:', uploadError.message);
      return res.status(503).json({ error: 'تعذر رفع الصورة. تأكد من إعدادات التخزين وواتساب.' });
    }
  });
});

app.use((error, _req, res, _next) => {
  console.error('Unhandled request error:', error);
  if (!res.headersSent) res.status(500).json({ error: 'حدث خطأ غير متوقع.' });
});

module.exports = app;
