import express from "express";
import { getOpoq, createOpoq, updateOpoq, deleteOpoq } from "../controllers/opoqController.js";

const router = express.Router();

router.get("/", getOpoq);
router.post("/", createOpoq);
router.put("/:id", updateOpoq);
router.delete("/:id", deleteOpoq);

export default router;