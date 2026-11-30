require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const cloudinary = require('cloudinary').v2;
const path = require('path');
const app = express();
app.use(cors());
app.use(express.json({ limit: '30kb' }));
app.use(express.static(path.join(__dirname)));
app.use('/api/', rateLimit({ windowMs: 60 * 1000, limit: 12, standardHeaders: true, legacyHeaders: false }));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 8 }, fileFilter: (_req, file, cb) => cb(null, ['image/jpeg','image/png','image/webp'].includes(file.mimetype)) });
cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET });
const configured = () => process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_TEMPLATE_NAME && process.env.OWNER_WHATSAPP;
async function notifyOwner(parameters) {
  if (!configured()) throw new Error('WhatsApp Cloud API is not configured on the server.');
  const url = `https://graph.facebook.com/v22.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const response = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', to: process.env.OWNER_WHATSAPP, type: 'template', template: { name: process.env.WHATSAPP_TEMPLATE_NAME, language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'ar' }, components: [{ type: 'body', parameters: parameters.map(text => ({ type: 'text', text: String(text).slice(0, 900) })) }] } }) });
  const data = await response.json(); if (!response.ok) throw new Error(data.error?.message || 'WhatsApp notification failed'); return data;
}
app.post('/api/rsvp', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim().slice(0, 60);
    const status = String(req.body.status || '').trim();
    if (!name || !['حاضر', 'معتذر'].includes(status)) return res.status(400).json({ error: 'الاسم وحالة الرد مطلوبان' });
    const sentAt = new Date().toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'full', timeStyle: 'short' });
    await notifyOwner([`تأكيد حضور: ${name}`, sentAt, status]);
    res.json({ ok: true });
  } catch (e) { console.error(e.message); res.status(503).json({ error: 'تعذر إرسال الرد الخاص. راجع إعدادات WhatsApp Business.' }); }
});
app.post('/api/wish', async (req, res) => {
  try { const name = String(req.body.name || '').trim().slice(0,60); const message = String(req.body.message || '').trim().slice(0,1000); if (!name || !message) return res.status(400).json({ error: 'الاسم والرسالة مطلوبان' }); const sentAt = new Date().toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'full', timeStyle: 'short' }); await notifyOwner([name, sentAt, message]); res.json({ ok: true }); }
  catch (e) { console.error(e.message); res.status(503).json({ error: 'تعذر إرسال الإشعار الخاص. راجع إعدادات WhatsApp Business.' }); }
});
function uploadBuffer(buffer) { return new Promise((resolve, reject) => { const stream = cloudinary.uploader.upload_stream({ folder: 'islam-maryam-wedding', resource_type: 'image' }, (err, result) => err ? reject(err) : resolve(result)); stream.end(buffer); }); }
app.post('/api/photos', upload.array('photos', 8), async (req, res) => {
  try { if (!req.files?.length) return res.status(400).json({ error: 'لم يتم اختيار صور' }); if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) throw new Error('Cloudinary is not configured'); const uploaded = await Promise.all(req.files.map(f => uploadBuffer(f.buffer))); const urls = uploaded.map(x => x.secure_url); const sentAt = new Date().toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'full', timeStyle: 'short' }); await notifyOwner(['صور جديدة من ضيوف الفرح', sentAt, urls.join('\n')]); res.json({ ok: true, photos: urls }); }
  catch (e) { console.error(e.message); res.status(503).json({ error: 'تعذر رفع الصور أو إرسال إشعارها. راجع إعدادات التخزين وواتساب.' }); }
});
app.get('/api/health', (_req, res) => res.json({ ok: true }));
const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Wedding site running on port ${port}`));
