import mongoose from 'mongoose';

const wishlistSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      unique: true,
    },
    products: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Product',
          required: true,
        },
      ],
      default: [],
      validate: {
        validator(items) {
          const ids = items.map((id) => id?.toString());
          return new Set(ids).size === ids.length;
        },
        message: 'Wishlist cannot contain duplicate products',
      },
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

const Wishlist = mongoose.model('Wishlist', wishlistSchema);

export default Wishlist;
