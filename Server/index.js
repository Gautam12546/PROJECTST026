const express = require('express');
const http = require('http');
const mongoose = require('mongoose');
const bodyParser = require('body-parser');
const cors = require('cors');
const bcrypt = require('bcrypt');
const path = require('path');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
require('dotenv').config();
const { ShopUser, Table, Order } = require('./mongodb');

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
  },
});
const port = process.env.port;
const BASE_URL = (process.env.BASE_URL || 'https://restro-27c7.onrender.com').replace(/\/+$/, '');
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1d';

app.use(express.json());
app.use(bodyParser.urlencoded({ extended: false }));
app.use(express.urlencoded({ extended: true }));
app.use(cors());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const EMAIL = process.env.EMAIL;
const PASSWORD = process.env.PASSWORD;

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function normalizeTaxRate(user) {
  return typeof user?.taxRate === 'number' && Number.isFinite(user.taxRate)
    ? user.taxRate
    : 5;
}

function normalizeMenuItem(item) {
  const obj = typeof item.toObject === 'function' ? item.toObject() : { ...item };
  return {
    ...obj,
    description: typeof obj.description === 'string' ? obj.description : '',
    inStock: obj.inStock !== false,
  };
}

function sanitizeUser(user) {
  if (!user) return null;
  const obj = typeof user.toObject === 'function' ? user.toObject() : { ...user };
  delete obj.password;
  delete obj.verificationToken;
  obj.taxRate = normalizeTaxRate(obj);
  if (Array.isArray(obj.menu)) {
    obj.menu = obj.menu.map(normalizeMenuItem);
  }
  return obj;
}

function createRateLimiter({ windowMs, maxRequests, keyFn, message }) {
  const hits = new Map();

  return (req, res, next) => {
    const now = Date.now();
    const key = keyFn(req);

    if (hits.size > 1000) {
      for (const [entryKey, timestamps] of hits.entries()) {
        const fresh = timestamps.filter((ts) => now - ts < windowMs);
        if (fresh.length === 0) {
          hits.delete(entryKey);
        } else {
          hits.set(entryKey, fresh);
        }
      }
    }

    const recent = (hits.get(key) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      const retryAfterSec = Math.ceil((windowMs - (now - recent[0])) / 1000);
      res.set('Retry-After', String(Math.max(1, retryAfterSec)));
      return res.status(429).send({ message });
    }

    recent.push(now);
    hits.set(key, recent);
    return next();
  };
}

const orderRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 10,
  keyFn: (req) => {
    const tableToken =
      typeof req.body?.token === 'string' ? req.body.token.trim().toLowerCase() : 'unknown';
    return `${req.ip || 'unknown'}:${tableToken}`;
  },
  message: 'Too many orders placed from this table. Please wait a minute and try again.',
});

const signatureRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 20,
  keyFn: (req) => `${req.userId || 'anon'}:${req.ip || 'unknown'}`,
  message: 'Too many upload requests. Please wait a minute and try again.',
});

const ALLOWED_IMAGE_FORMATS = 'jpg,jpeg,png,webp,gif';

function getCloudinaryConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) {
    return null;
  }
  return { cloudName, apiKey, apiSecret };
}

function signCloudinaryParams(params, apiSecret) {
  const paramString = Object.keys(params)
    .sort()
    .filter((key) => params[key] !== undefined && params[key] !== null && params[key] !== '')
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return crypto
    .createHash('sha1')
    .update(`${paramString}${apiSecret}`)
    .digest('hex');
}

function isOurCloudinaryImageUrl(rawUrl, cloudName) {
  if (!cloudName || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'res.cloudinary.com' &&
      parsed.pathname.startsWith(`/${cloudName}/image/upload/`)
    );
  } catch {
    return false;
  }
}

function verifyOwnerJwt(token) {
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  if (!decoded || typeof decoded !== 'object' || typeof decoded.exp !== 'number' || !decoded.data) {
    throw new Error('Invalid or non-expiring token');
  }
  if (!mongoose.Types.ObjectId.isValid(decoded.data)) {
    throw new Error('Invalid token subject');
  }
  return decoded;
}

function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).send({ message: 'Authentication token required' });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).send({ message: 'Authentication token required' });
  }

  try {
    const decoded = verifyOwnerJwt(token);
    req.userId = decoded.data;
    return next();
  } catch (error) {
    return res.status(401).send({ message: 'Invalid or expired token' });
  }
}

function formatOwnerOrderPayload(order) {
  if (!order) return null;
  const obj = typeof order.toObject === 'function' ? order.toObject() : { ...order };
  delete obj.orderToken;
  return obj;
}

function createAuthSocketError(message) {
  const err = new Error(`AUTH_ERROR: ${message}`);
  err.data = { code: 'AUTH_ERROR' };
  return err;
}

io.use(async (socket, next) => {
  const { token, orderToken } = socket.handshake.auth || {};

  if (typeof token === 'string' && token.trim()) {
    try {
      const decoded = verifyOwnerJwt(token.trim());
      socket.data.role = 'owner';
      socket.data.userId = decoded.data;
      socket.data.tokenExp = decoded.exp;
      return next();
    } catch (error) {
      return next(createAuthSocketError('Invalid or expired token'));
    }
  }

  if (typeof orderToken === 'string' && /^[a-f0-9]+$/i.test(orderToken.trim())) {
    try {
      const cleanToken = orderToken.trim();
      const exists = await Order.exists({ orderToken: cleanToken });
      if (!exists) {
        const err = new Error('ORDER_NOT_FOUND');
        err.data = { code: 'ORDER_NOT_FOUND' };
        return next(err);
      }
      socket.data.role = 'customer';
      socket.data.orderToken = cleanToken;
      return next();
    } catch (error) {
      return next(new Error('Internal Server Error'));
    }
  }

  return next(createAuthSocketError('Authentication required'));
});

io.on('connection', (socket) => {
  if (socket.data.role === 'owner') {
    socket.join(`owner:${socket.data.userId}`);

    let expiryTimer = null;
    const scheduleDisconnectAtExpiry = () => {
      const remainingMs = socket.data.tokenExp * 1000 - Date.now();
      if (remainingMs <= 0) {
        socket.emit('auth_expired', { message: 'Session expired' });
        socket.disconnect(true);
        return;
      }
      const delay = Math.min(remainingMs, 2147483647);
      expiryTimer = setTimeout(scheduleDisconnectAtExpiry, delay);
    };

    scheduleDisconnectAtExpiry();
    socket.on('disconnect', () => {
      if (expiryTimer) clearTimeout(expiryTimer);
    });
  } else if (socket.data.role === 'customer') {
    socket.join(`order:${socket.data.orderToken}`);
  }
});

function formatPublicMenuData(user, extra = {}) {
  return {
    shopName: user.shopName,
    category: user.category,
    menu: (user.menu || []).map(normalizeMenuItem),
    taxRate: normalizeTaxRate(user),
    ...extra,
  };
}

async function sendPublicMenu(id, res) {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).send({ data: null, message: 'Invalid QR code' });
  }

  try {
    const user = await ShopUser.findById(id).select('shopName category menu taxRate').lean();
    if (!user) {
      return res.status(404).send({ data: null, message: 'Invalid QR code' });
    }

    return res.send({
      data: formatPublicMenuData(user),
    });
  } catch (error) {
    console.error(error);
    return res.status(500).send({ message: 'Internal Server Error' });
  }
}

app.get('/health', (_req, res) => {
  return res.status(200).send({ status: 'ok' });
});

app.post('/register', async (req, res) => {
  try {
    const { email, password, shopName, number } = req.body;
    const verificationToken = crypto.randomBytes(20).toString('hex');
    const existingUser = await ShopUser.findOne({ email });
    if (existingUser) {
      return res.send({ message: 'User Already Exist' });
    }

    const hash = await bcrypt.hash(password, 10);
    const newuser = await ShopUser.create({
      email,
      password: hash,
      shopName,
      number,
      verificationToken,
    });

    res.send({ message: 'Verify your Email', data: sanitizeUser(newuser) });

    const encodedToken = encodeURIComponent(verificationToken);
    const verificationLink = `${BASE_URL}/verify/${encodedToken}`;
    const transporter = nodemailer.createTransport({
      service: 'Gmail',
      host: 'smtp.gmail.com',
      port: 465,
      auth: {
        user: EMAIL,
        pass: PASSWORD,
      },
    });
    const mailOption = {
      from: EMAIL,
      to: email,
      subject: 'Account Verification',
      html: `Click <a href ="${verificationLink}">here</a> to verify your Account.`,
    };

    transporter.sendMail(mailOption, (error, info) => {
      if (error) {
        console.error(error);
      } else {
        console.log('Verification email sent: ' + info.response);
      }
    });
  } catch (error) {
    console.error(error);
    if (!res.headersSent) {
      res.status(500).send({ message: 'Internal Server Error' });
    }
  }
});

app.get('/verify/:id', async (req, res) => {
  const { id: token } = req.params;
  const user = await ShopUser.findOne({ verificationToken: token });
  if (!user || user.verified) {
    return res.status(404).json({ success: false, message: 'Invalid verification token.' });
  }
  user.verified = true;
  await user.save();
  res.status(200).send('Account verified successfully.');
});

app.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await ShopUser.findOne({ email });
    if (!user) {
      return res.send({ message: 'Incorrect Data' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (isMatch && user.verified) {
      const token = jwt.sign(
        { data: user._id },
        process.env.JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
      );
      return res.send({
        message: 'Login successfully',
        data: sanitizeUser(user),
        token,
      });
    }

    return res.send({ message: 'Incorrect Data' });
  } catch (error) {
    console.error(error);
    return res.status(500).send({ message: 'Internal Server Error' });
  }
});

app.post('/upload/signature', authenticateToken, signatureRateLimiter, (req, res) => {
  const config = getCloudinaryConfig();
  if (!config) {
    return res.status(500).send({ message: 'Image upload service is not configured' });
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const folder = `restro/${req.userId}`;
  const allowedFormats = ALLOWED_IMAGE_FORMATS;
  const signature = signCloudinaryParams(
    {
      allowed_formats: allowedFormats,
      folder,
      timestamp,
    },
    config.apiSecret
  );

  return res.send({
    signature,
    timestamp,
    cloudName: config.cloudName,
    apiKey: config.apiKey,
    folder,
    allowedFormats,
  });
});

app.post('/addmenu', authenticateToken, async (req, res) => {
  try {
    const { itemname, price, category, file, description, inStock } = req.body;
    if (typeof itemname !== 'string' || !itemname.trim()) {
      return res.status(400).send({ message: 'Item name is required' });
    }
    const numericPrice = Number(price);
    if (price === '' || price === undefined || price === null || !Number.isFinite(numericPrice) || numericPrice < 0) {
      return res.status(400).send({ message: 'Item price must be a non-negative number' });
    }
    if (typeof category !== 'string' || !category.trim()) {
      return res.status(400).send({ message: 'Category is required' });
    }
    if (typeof file !== 'string' || !file.trim()) {
      return res.status(400).send({ message: 'Item image is required' });
    }
    const cloudinaryConfig = getCloudinaryConfig();
    if (!cloudinaryConfig) {
      return res.status(500).send({ message: 'Image upload service is not configured' });
    }
    if (!isOurCloudinaryImageUrl(file, cloudinaryConfig.cloudName)) {
      return res.status(400).send({ message: 'Invalid image URL' });
    }
    if (description !== undefined && typeof description !== 'string') {
      return res.status(400).send({ message: 'Description must be a string' });
    }
    if (inStock !== undefined && typeof inStock !== 'boolean') {
      return res.status(400).send({ message: 'inStock must be a boolean' });
    }

    const user = await ShopUser.findById(req.userId).select('-password -verificationToken');
    if (!user) {
      return res.status(404).send({ data: null, message: 'User not found' });
    }

    const newMenuItem = {
      productName: itemname.trim(),
      productPrice: numericPrice,
      productCategory: category.trim(),
      productImage: file.trim(),
      description: typeof description === 'string' ? description.trim().slice(0, 300) : '',
      inStock: inStock === undefined ? true : inStock,
    };

    user.menu.push(newMenuItem);
    await user.save();

    res.send({ data: sanitizeUser(user), message: 'Item Added Successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Internal Server Error' });
  }
});

app.post('/addcategory', authenticateToken, async (req, res) => {
  try {
    const { itemname, file } = req.body;
    if (typeof itemname !== 'string' || !itemname.trim()) {
      return res.status(400).send({ message: 'Category name is required' });
    }
    if (typeof file !== 'string' || !file.trim()) {
      return res.status(400).send({ message: 'Category image is required' });
    }
    const cloudinaryConfig = getCloudinaryConfig();
    if (!cloudinaryConfig) {
      return res.status(500).send({ message: 'Image upload service is not configured' });
    }
    if (!isOurCloudinaryImageUrl(file, cloudinaryConfig.cloudName)) {
      return res.status(400).send({ message: 'Invalid image URL' });
    }

    const user = await ShopUser.findById(req.userId).select('-password -verificationToken');
    if (!user) {
      return res.status(404).send({ data: null, message: 'User not found' });
    }

    const newCategoryItem = {
      categoryName: itemname.trim(),
      categoryImage: file.trim(),
    };

    user.category.push(newCategoryItem);
    await user.save();

    res.send({ data: newCategoryItem, message: 'New Category Addede' });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Internal Server Error' });
  }
});

app.get('/menu', authenticateToken, async (req, res) => {
  try {
    const user = await ShopUser.findById(req.userId).select('menu');
    if (!user) {
      return res.status(404).send({ data: null, message: 'User not found' });
    }
    res.send({ data: (user.menu || []).map(normalizeMenuItem) });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Internal Server Error' });
  }
});

app.get('/public/menu/:id', async (req, res) => {
  return sendPublicMenu(req.params.id, res);
});

app.get('/usermenu', async (req, res) => {
  return sendPublicMenu(req.query.value, res);
});

app.get('/getdata', authenticateToken, async (req, res) => {
  try {
    const user = await ShopUser.findById(req.userId).select('-password -verificationToken');
    if (!user) {
      return res.status(404).send({ data: null, message: 'User not found' });
    }
    res.send({ data: sanitizeUser(user) });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Internal Server Error' });
  }
});

app.get('/itemdetail', authenticateToken, async (req, res) => {
  const id = req.query.value;
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).send({ data: null, message: 'Invalid item ID' });
  }

  try {
    const user = await ShopUser.findOne(
      { _id: req.userId, 'menu._id': id },
      { 'menu.$': 1 }
    );
    if (!user) {
      return res.status(404).send({ data: null, message: 'Item not found' });
    }

    const item = user.menu[0];
    if (!item) {
      return res.status(404).send({ data: null, message: 'Item not found' });
    }

    res.send({ data: normalizeMenuItem(item) });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Internal Server Error' });
  }
});

// Update a menu item by ID (owner-scoped)
app.put('/menu/:id', authenticateToken, async (req, res) => {
  const itemId = req.params.id;
  const { itemname, price, categorys, file, description, inStock } = req.body;

  if (!mongoose.Types.ObjectId.isValid(itemId)) {
    return res.status(400).send({ message: 'Invalid item ID' });
  }
  if (typeof itemname !== 'string' || !itemname.trim()) {
    return res.status(400).send({ message: 'Item name is required' });
  }
  const numericPrice = Number(price);
  if (price === '' || price === undefined || price === null || !Number.isFinite(numericPrice) || numericPrice < 0) {
    return res.status(400).send({ message: 'Item price must be a non-negative number' });
  }
  if (typeof categorys !== 'string' || !categorys.trim()) {
    return res.status(400).send({ message: 'Category is required' });
  }
  if (description !== undefined && typeof description !== 'string') {
    return res.status(400).send({ message: 'Description must be a string' });
  }
  if (inStock !== undefined && typeof inStock !== 'boolean') {
    return res.status(400).send({ message: 'inStock must be a boolean' });
  }

  try {
    const user = await ShopUser.findOne({ _id: req.userId, 'menu._id': itemId }).select(
      '-password -verificationToken'
    );
    if (!user) {
      return res.status(404).send({ message: 'Item not found' });
    }

    const menuItem = user.menu.find((item) => item._id.toString() === itemId);
    if (!menuItem) {
      return res.status(404).send({ message: 'Item not found' });
    }

    menuItem.productName = itemname.trim();
    menuItem.productPrice = numericPrice;
    menuItem.productCategory = categorys.trim();
    if (file !== undefined && file !== null) {
      if (typeof file !== 'string' || !file.trim()) {
        return res.status(400).send({ message: 'Item image is required' });
      }
      const trimmedFile = file.trim();
      if (trimmedFile !== menuItem.productImage) {
        const cloudinaryConfig = getCloudinaryConfig();
        if (!cloudinaryConfig) {
          return res.status(500).send({ message: 'Image upload service is not configured' });
        }
        if (!isOurCloudinaryImageUrl(trimmedFile, cloudinaryConfig.cloudName)) {
          return res.status(400).send({ message: 'Invalid image URL' });
        }
        menuItem.productImage = trimmedFile;
      }
    }
    if (description !== undefined) {
      menuItem.description = description.trim().slice(0, 300);
    }
    if (inStock !== undefined) {
      menuItem.inStock = inStock;
    }

    await user.save();

    res.send({ message: 'Item updated successfully', data: normalizeMenuItem(menuItem) });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Internal Server Error' });
  }
});

// Delete a menu item by ID (owner-scoped)
app.delete('/menu/:itemId', authenticateToken, async (req, res) => {
  const { itemId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(itemId)) {
    return res.status(400).send({ message: 'Invalid item ID' });
  }

  try {
    const user = await ShopUser.findOne({ _id: req.userId, 'menu._id': itemId }).select(
      '-password -verificationToken'
    );
    if (!user) {
      return res.status(404).send({ message: 'Menu item not found' });
    }

    const menuIndex = user.menu.findIndex((item) => item._id.toString() === itemId);
    if (menuIndex === -1) {
      return res.status(404).send({ message: 'Menu item not found' });
    }

    user.menu.splice(menuIndex, 1);
    await user.save();

    res.send({ message: 'Item deleted successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Internal Server Error' });
  }
});

// Delete a category by ID (owner-scoped)
app.delete('/category/:itemId', authenticateToken, async (req, res) => {
  const { itemId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(itemId)) {
    return res.status(400).send({ message: 'Invalid category ID' });
  }

  try {
    const user = await ShopUser.findOne({ _id: req.userId, 'category._id': itemId }).select(
      '-password -verificationToken'
    );
    if (!user) {
      return res.status(404).send({ message: 'Category not found' });
    }

    const categoryIndex = user.category.findIndex((item) => item._id.toString() === itemId);
    if (categoryIndex === -1) {
      return res.status(404).send({ message: 'Category not found' });
    }

    user.category.splice(categoryIndex, 1);
    await user.save();

    res.send({ message: 'category deleted successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Internal Server Error' });
  }
});

// List tables owned by the authenticated shop
app.get('/tables', authenticateToken, async (req, res) => {
  try {
    const tables = await Table.find({ owner: req.userId }).sort({ createdAt: -1 });
    res.send({ data: tables });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Internal Server Error' });
  }
});

// Create a table with a unique random hex token
app.post('/tables', authenticateToken, async (req, res) => {
  const { tableNumber: rawTableNumber } = req.body;
  if (typeof rawTableNumber !== 'string') {
    return res.status(400).send({ message: 'Table number must be a string' });
  }

  const tableNumber = rawTableNumber.trim();
  if (!tableNumber || tableNumber.length > 10) {
    return res.status(400).send({ message: 'Table number must be between 1 and 10 characters' });
  }

  try {
    const user = await ShopUser.findById(req.userId).select('_id');
    if (!user) {
      return res.status(404).send({ message: 'User not found' });
    }

    const token = crypto.randomBytes(16).toString('hex');
    const table = await Table.create({
      owner: req.userId,
      tableNumber,
      token,
    });

    return res.status(201).send({ data: table, message: 'Table created successfully' });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).send({ message: 'Table number already exists' });
    }
    console.error(error);
    return res.status(500).send({ message: 'Internal Server Error' });
  }
});

// Delete a table by ID (owner-scoped)
app.delete('/tables/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).send({ message: 'Invalid table ID' });
  }

  try {
    const deletedTable = await Table.findOneAndDelete({ _id: id, owner: req.userId });
    if (!deletedTable) {
      return res.status(404).send({ message: 'Table not found' });
    }

    return res.send({ message: 'Table deleted successfully' });
  } catch (error) {
    console.error(error);
    return res.status(500).send({ message: 'Internal Server Error' });
  }
});

// Public customer-safe table menu endpoint
app.get('/public/table/:token', async (req, res) => {
  const { token } = req.params;
  if (!token || !/^[a-f0-9]+$/i.test(token)) {
    return res.status(400).send({ data: null, message: 'Invalid QR code' });
  }

  try {
    const table = await Table.findOne({ token }).lean();
    if (!table) {
      return res.status(404).send({ data: null, message: 'Invalid QR code' });
    }

    const user = await ShopUser.findById(table.owner).select('shopName category menu taxRate').lean();
    if (!user) {
      return res.status(404).send({ data: null, message: 'Invalid QR code' });
    }

    return res.send({
      data: formatPublicMenuData(user, { tableNumber: table.tableNumber }),
    });
  } catch (error) {
    console.error(error);
    return res.status(500).send({ message: 'Internal Server Error' });
  }
});

// Update shop tax rate (owner-scoped)
app.put('/shop/tax-rate', authenticateToken, async (req, res) => {
  const { taxRate } = req.body;
  if (typeof taxRate !== 'number' || !Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
    return res.status(400).send({ message: 'Tax rate must be a number between 0 and 100' });
  }

  try {
    const roundedTaxRate = round2(taxRate);
    const user = await ShopUser.findByIdAndUpdate(
      req.userId,
      { taxRate: roundedTaxRate },
      { new: true }
    ).select('-password -verificationToken');

    if (!user) {
      return res.status(404).send({ message: 'User not found' });
    }

    return res.send({ data: sanitizeUser(user), message: 'Tax rate updated successfully' });
  } catch (error) {
    console.error(error);
    return res.status(500).send({ message: 'Internal Server Error' });
  }
});

// Public customer order submission (server-side pricing & validation)
app.post('/public/orders', orderRateLimiter, async (req, res) => {
  const { token, items } = req.body;

  if (typeof token !== 'string' || !/^[a-f0-9]+$/i.test(token.trim())) {
    return res.status(400).send({ message: 'Invalid QR code' });
  }
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return res.status(400).send({ message: 'Order must contain between 1 and 50 items' });
  }

  const requestedQuantities = new Map();
  let totalQuantity = 0;

  for (const entry of items) {
    if (!entry || typeof entry !== 'object') {
      return res.status(400).send({ message: 'Invalid order item format' });
    }
    const { itemId, quantity } = entry;
    if (typeof itemId !== 'string' || !mongoose.Types.ObjectId.isValid(itemId)) {
      return res.status(400).send({ message: 'Invalid menu item ID' });
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      return res.status(400).send({ message: 'Item quantity must be an integer between 1 and 20' });
    }

    const merged = (requestedQuantities.get(itemId) || 0) + quantity;
    if (merged > 20) {
      return res.status(400).send({ message: 'Maximum quantity per item is 20' });
    }
    totalQuantity += quantity;
    if (totalQuantity > 50) {
      return res.status(400).send({ message: 'Maximum total items per order is 50' });
    }
    requestedQuantities.set(itemId, merged);
  }

  try {
    const table = await Table.findOne({ token: token.trim() }).lean();
    if (!table) {
      return res.status(404).send({ message: 'Invalid QR code' });
    }

    const user = await ShopUser.findById(table.owner).select('shopName menu taxRate').lean();
    if (!user) {
      return res.status(404).send({ message: 'Invalid QR code' });
    }

    const menuMap = new Map(
      (user.menu || []).map((item) => [item._id.toString(), item])
    );

    const snapshotItems = [];
    let rawSubtotal = 0;

    for (const [itemId, quantity] of requestedQuantities.entries()) {
      const menuItem = menuMap.get(itemId);
      if (!menuItem) {
        return res.status(400).send({ message: 'One or more menu items were not found' });
      }
      if (menuItem.inStock === false) {
        return res.status(400).send({ message: `${menuItem.productName} is currently sold out` });
      }

      const price = Number(menuItem.productPrice);
      rawSubtotal += price * quantity;
      snapshotItems.push({
        itemId: menuItem._id,
        name: menuItem.productName,
        price,
        quantity,
      });
    }

    const subtotal = round2(rawSubtotal);
    const taxRate = normalizeTaxRate(user);
    const tax = round2(subtotal * (taxRate / 100));
    const total = round2(subtotal + tax);
    const orderToken = crypto.randomBytes(16).toString('hex');
    const orderNumber = String(crypto.randomInt(100000, 1000000));

    const order = await Order.create({
      owner: table.owner,
      table: table._id,
      tableNumber: table.tableNumber,
      orderNumber,
      items: snapshotItems,
      subtotal,
      taxRate,
      tax,
      total,
      status: 'received',
      orderToken,
    });

    io.to(`owner:${table.owner.toString()}`).emit(
      'order:created',
      formatOwnerOrderPayload(order)
    );

    return res.status(201).send({
      message: 'Order sent successfully',
      data: {
        orderToken: order.orderToken,
        orderNumber: order.orderNumber,
        shopName: user.shopName,
        tableNumber: order.tableNumber,
        items: order.items,
        subtotal: order.subtotal,
        taxRate: order.taxRate,
        tax: order.tax,
        total: order.total,
        status: order.status,
        createdAt: order.createdAt,
      },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).send({ message: 'Internal Server Error' });
  }
});

// Public customer order confirmation lookup by orderToken (omits secret orderToken in UI payload)
app.get('/public/orders/:orderToken', async (req, res) => {
  const { orderToken } = req.params;
  if (!orderToken || !/^[a-f0-9]+$/i.test(orderToken)) {
    return res.status(400).send({ data: null, message: 'Invalid order link' });
  }

  try {
    const order = await Order.findOne({ orderToken }).lean();
    if (!order) {
      return res.status(404).send({ data: null, message: 'Order not found' });
    }

    const user = await ShopUser.findById(order.owner).select('shopName').lean();

    return res.send({
      data: {
        orderNumber: order.orderNumber,
        shopName: user?.shopName || '',
        tableNumber: order.tableNumber,
        items: order.items,
        subtotal: order.subtotal,
        taxRate: order.taxRate,
        tax: order.tax,
        total: order.total,
        status: order.status,
        createdAt: order.createdAt,
      },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).send({ message: 'Internal Server Error' });
  }
});

// Protected owner orders list (newest active orders first, max 100)
app.get('/orders', authenticateToken, async (req, res) => {
  try {
    const orders = await Order.aggregate([
      { $match: { owner: new mongoose.Types.ObjectId(req.userId) } },
      {
        $addFields: {
          isServed: { $cond: [{ $eq: ['$status', 'served'] }, 1, 0] },
        },
      },
      { $sort: { isServed: 1, createdAt: -1 } },
      { $limit: 100 },
      { $project: { isServed: 0, orderToken: 0 } },
    ]);

    return res.send({ data: orders });
  } catch (error) {
    console.error(error);
    return res.status(500).send({ message: 'Internal Server Error' });
  }
});

// Protected owner order status update
const VALID_ORDER_STATUSES = ['received', 'preparing', 'ready', 'served'];

app.patch('/orders/:id/status', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).send({ message: 'Invalid order ID' });
  }
  if (!VALID_ORDER_STATUSES.includes(status)) {
    return res.status(400).send({ message: 'Invalid order status' });
  }

  try {
    const order = await Order.findOneAndUpdate(
      { _id: id, owner: req.userId },
      { status },
      { new: true }
    );

    if (!order) {
      return res.status(404).send({ message: 'Order not found' });
    }

    const ownerOrder = formatOwnerOrderPayload(order);
    io.to(`owner:${req.userId}`).emit('order:updated', ownerOrder);
    io.to(`order:${order.orderToken}`).emit('order:status', {
      orderNumber: order.orderNumber,
      status: order.status,
      updatedAt: order.updatedAt,
    });

    return res.send({ data: ownerOrder, message: 'Order status updated' });
  } catch (error) {
    console.error(error);
    return res.status(500).send({ message: 'Internal Server Error' });
  }
});

server.listen(port, () => {
  console.log(`App listening on port ${port}`);
});
