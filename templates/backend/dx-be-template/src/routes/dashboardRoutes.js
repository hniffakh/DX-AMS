import { Router } from "express";
import { authenticate } from "../middleware/authenticate.js";
import { getDashboard } from "../controllers/dashboardController.js";

const router = Router();

router.use(authenticate);

// Admin & user boleh melihat dashboard
router.get("/", getDashboard);

export default router;