import { Router } from "express";
import { create } from "./handler";

export const router = Router();
router.post("/", create);
