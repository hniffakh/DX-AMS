import { Router } from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorizeRoles } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { createReplacementSchema, statusNoteSchema, closeReplacementSchema} from "../validations/replacementValidation.js";
import { getReplacementOptions, getReplacements, createReplacement, progressReplacement, closeReplacement, cancelReplacement} from "../controllers/replacementController.js";

const router = Router();

router.use(authenticate);
router.get("/options", getReplacementOptions);
router.get("/", getReplacements);
// Open (Request): admin & user
router.post("/", validate(createReplacementSchema), createReplacement);
// On Progress (Check) & Close (Solved): hanya admin
router.patch("/:id/progress", authorizeRoles("admin"), validate(statusNoteSchema), progressReplacement);
router.patch("/:id/close", authorizeRoles("admin"), validate(closeReplacementSchema), closeReplacement);
// Cancel: admin, atau pemilik pengajuan selama masih Open
router.patch("/:id/cancel", validate(statusNoteSchema), cancelReplacement);

export default router;