
import { Router } from "express";
import { authenticate } from "../middleware/authenticate.js";
import { validate } from "../middleware/validate.js";
import { createLineSchema, updateLineSchema} from "../validations/lineValidation.js";
import { sanitizeLineInput } from "../sanitizers/lineSanitizer.js";
import { getAllLines, getLineByCode, createLine, updateLine, deleteLine} from "../controllers/lineController.js";

const router = Router();

router.use(authenticate);
router.get("/", getAllLines);
router.get("/:line_code", getLineByCode);
router.post("/", validate(createLineSchema, sanitizeLineInput), createLine);
router.put( "/:line_code", validate(updateLineSchema, sanitizeLineInput), updateLine);
router.delete("/:line_code", deleteLine);

export default router;