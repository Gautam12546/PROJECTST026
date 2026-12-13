const mongoose = require("mongoose");
require('dotenv').config();
mongoose.connect(process.env.MONGO_URL)
.then(()=>{
    console.log("mongodb connected");
})
.catch(()=>{
    console.log("failed to connect database");
})

const menuItemSchema = mongoose.Schema({
    productName: {
      type: String,
      required: true,
      trim: true
    },
    productPrice: {
      type: Number,
      required: true,
      min: 0
    },
    productCategory:{
      type: String,
      required: true,
    },
    productImage: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 300
    },
    inStock: {
      type: Boolean,
      default: true
    },
  });

  const categoryItemSchema = mongoose.Schema({
    categoryName: {
      type: String,
      required: true,
      trim: true
    },
    categoryImage: {
      type: String,
      required: true,
    },
  });
  
  const shopUserSchema = mongoose.Schema({
    email: {
      type: String,
      required: true,
      unique: true,
    //   trim: true,
    //   lowercase: true,
    //   match: [/.+@.+\..+/, 'Please fill a valid email address']
    },
    password: {
      type: String,
      required: true
    },
    shopName: {
      type: String,
      required: true,
    //   trim: true
    },
    number: {
      type: String,
      required: true,
    //   match: [/^\d{10}$/, 'Please fill a valid 10-digit number']
    },
    category: {
      type: [categoryItemSchema],
      default: []
    },
    menu: {
      type: [menuItemSchema],
      default: []
    },
    verificationToken: {
      type: String,
    },
    verified: {
      type: Boolean,
      default: false
    },
    taxRate: {
      type: Number,
      default: 5,
      min: 0,
      max: 100
    },
  }, {
    timestamps: true
  });

  function stripSensitiveFields(_doc, ret) {
    delete ret.password;
    delete ret.verificationToken;
    return ret;
  }

  shopUserSchema.set('toJSON', { transform: stripSensitiveFields });
  shopUserSchema.set('toObject', { transform: stripSensitiveFields });
  
  const ShopUser = mongoose.model('ShopUser', shopUserSchema);

  const tableSchema = mongoose.Schema({
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ShopUser',
      required: true,
      index: true
    },
    tableNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: 10
    },
    token: {
      type: String,
      required: true,
      unique: true,
      index: true
    }
  }, {
    timestamps: true
  });

  tableSchema.index({ owner: 1, tableNumber: 1 }, { unique: true });

  const Table = mongoose.model('Table', tableSchema);

  const orderItemSnapshotSchema = mongoose.Schema({
    itemId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    price: {
      type: Number,
      required: true,
      min: 0
    },
    quantity: {
      type: Number,
      required: true,
      min: 1
    }
  }, { _id: false });

  const orderSchema = mongoose.Schema({
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ShopUser',
      required: true,
      index: true
    },
    table: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Table',
      required: true
    },
    tableNumber: {
      type: String,
      required: true,
      trim: true
    },
    orderNumber: {
      type: String,
      required: true,
      trim: true
    },
    items: {
      type: [orderItemSnapshotSchema],
      required: true
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0
    },
    taxRate: {
      type: Number,
      required: true,
      min: 0,
      max: 100
    },
    tax: {
      type: Number,
      required: true,
      min: 0
    },
    total: {
      type: Number,
      required: true,
      min: 0
    },
    status: {
      type: String,
      enum: ['received', 'preparing', 'ready', 'served'],
      default: 'received',
      index: true
    },
    orderToken: {
      type: String,
      required: true,
      unique: true,
      index: true
    }
  }, {
    timestamps: true
  });

  orderSchema.index({ owner: 1, createdAt: -1 });

  const Order = mongoose.model('Order', orderSchema);

  module.exports = { ShopUser, Table, Order };