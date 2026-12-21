import express from "express";
import mongoose from "mongoose";
import { Recipe } from "../models/Recipe.js";
import { requireAuth } from "../middleware/auth.js";
import { User } from "../models/User.js";

export const recipesRouter = express.Router();

// Express 4 nu prinde erorile din handler-ele async: le trimitem la error handler
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// câmpuri pe care clientul nu are voie să le seteze direct
function sanitize(body) {
  const { _id, createdBy, createdAt, updatedAt, __v, ...rest } = body || {};
  return rest;
}

// public: list recipes
recipesRouter.get("/", wrap(async (req, res) => {
  const recipes = await Recipe.find()
    .sort({ createdAt: -1 })
    .populate("createdBy", "email name");
  res.json(recipes);
}));

// public: get one
recipesRouter.get("/:id", wrap(async (req, res) => {
  const recipe = await Recipe.findById(req.params.id).populate("createdBy", "email name");
  if (!recipe) return res.status(404).json({ error: "Not found" });
  res.json(recipe);
}));

// auth: create
recipesRouter.post("/", requireAuth, wrap(async (req, res) => {
  const created = await Recipe.create({
    ...sanitize(req.body),
    createdBy: req.user.userId
  });
  const populated = await created.populate("createdBy", "email name");
  res.status(201).json(populated);
}));

// auth: update (only owner)
recipesRouter.put("/:id", requireAuth, wrap(async (req, res) => {
  const recipe = await Recipe.findById(req.params.id);
  if (!recipe) return res.status(404).json({ error: "Not found" });

  if (recipe.createdBy.toString() !== req.user.userId) {
    return res.status(403).json({ error: "Forbidden" });
  }

  Object.assign(recipe, sanitize(req.body));
  await recipe.save();
  const populated = await recipe.populate("createdBy", "email name");
  res.json(populated);
}));

// auth: delete (only owner)
recipesRouter.delete("/:id", requireAuth, wrap(async (req, res) => {
  const recipe = await Recipe.findById(req.params.id);
  if (!recipe) return res.status(404).json({ error: "Not found" });

  if (recipe.createdBy.toString() !== req.user.userId) {
    return res.status(403).json({ error: "Forbidden" });
  }

  await Recipe.deleteOne({ _id: recipe._id });
  res.json({ ok: true });
}));

// auth: toggle favorite
recipesRouter.post("/:id/favorite", requireAuth, wrap(async (req, res) => {
  const userId = req.user.userId;
  const recipeId = req.params.id;

  if (!mongoose.isValidObjectId(recipeId) || !(await Recipe.exists({ _id: recipeId }))) {
    return res.status(404).json({ error: "Not found" });
  }

  const user = await User.findById(userId);
  if (!user) return res.status(404).json({ error: "User not found" });

  const index = user.favorites.findIndex(id => id.toString() === recipeId);

  if (index >= 0) {
    user.favorites.splice(index, 1); // remove
  } else {
    user.favorites.push(recipeId); // add
  }

  await user.save();
  res.json({ favorites: user.favorites });
}));

// auth: get favorites
recipesRouter.get("/favorites/me", requireAuth, wrap(async (req, res) => {
  const user = await User.findById(req.user.userId)
    .populate("favorites");
  if (!user) return res.status(404).json({ error: "User not found" });

  // rețetele șterse între timp apar ca null după populate
  res.json(user.favorites.filter(Boolean));
}));
