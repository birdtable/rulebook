import { Router } from "express";
import { router as orders } from "../domains/orders/router";

export const router = Router();
router.use("/orders", orders);
