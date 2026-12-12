const express = require('express');
const mongoose = require('mongoose');
const bodyParser = require('body-parser');
const cors = require('cors');
const bcrypt = require('bcrypt');
const path = require('path');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const jwt = require('jsonwebtoken');
require('dotenv').config();
const ShopUser = require('./mongodb');

const app = express();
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

function sanitizeUser(user) {
  if (!user) return null;
  const obj = typeof user.toObject === 'function' ? user.toObject() : { ...user };
  delete obj.password;
  delete obj.verificationToken;
  return obj;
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
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (!decoded || typeof decoded !== 'object' || typeof decoded.exp !== 'number' || !decoded.data) {
      return res.status(401).send({ message: 'Invalid or non-expiring token' });
    }
    if (!mongoose.Types.ObjectId.isValid(decoded.data)) {
      return res.status(401).send({ message: 'Invalid token subject' });
    }
    req.userId = decoded.data;
    return next();
  } catch (error) {
    return res.status(401).send({ message: 'Invalid or expired token' });
  }
}

async function sendPublicMenu(id, res) {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).send({ data: null, message: 'Invalid shop ID' });
  }

  try {
    const user = await ShopUser.findById(id).select('shopName category menu').lean();
    if (!user) {
      return res.status(404).send({ data: null, message: 'User not found' });
    }

    return res.send({
      data: {
        shopName: user.shopName,
        category: user.category,
        menu: user.menu,
      },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).send({ message: 'Internal Server Error' });
  }
}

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

app.post('/addmenu', authenticateToken, async (req, res) => {
  try {
    const { itemname, price, category, file } = req.body;
    const user = await ShopUser.findById(req.userId).select('-password -verificationToken');
    if (!user) {
      return res.status(404).send({ data: null, message: 'User not found' });
    }

    const newMenuItem = {
      productName: itemname,
      productPrice: price,
      productCategory: category,
      productImage: file,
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
    const user = await ShopUser.findById(req.userId).select('-password -verificationToken');
    if (!user) {
      return res.status(404).send({ data: null, message: 'User not found' });
    }

    const newCategoryItem = {
      categoryName: itemname,
      categoryImage: file,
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
    res.send({ data: user.menu });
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

    res.send({ data: item });
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: 'Internal Server Error' });
  }
});

// Update a menu item by ID (owner-scoped)
app.put('/menu/:id', authenticateToken, async (req, res) => {
  const itemId = req.params.id;
  const { itemname, price, categorys, file } = req.body;

  if (!mongoose.Types.ObjectId.isValid(itemId)) {
    return res.status(400).send({ message: 'Invalid item ID' });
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

    menuItem.productName = itemname;
    menuItem.productPrice = price;
    menuItem.productCategory = categorys;
    if (file) {
      menuItem.productImage = file;
    }

    await user.save();

    res.send({ message: 'Item updated successfully', data: menuItem });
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

app.listen(port, () => {
  console.log(`App listening on port ${port}`);
});
