// Local development server. Vercel imports index.js directly.
const path = require('path');
const express = require('express');
const app = require('./index');
app.use(express.static(path.join(__dirname, 'public')));
const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Wedding site running at http://localhost:${port}`));
