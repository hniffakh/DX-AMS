import { Router } from "express";
import { authenticate } from "../middleware/authenticate.js";
import { authorizeRoles } from "../middleware/authorize.js";
import { getAssets, getAssetTransactionOptions, createAssetTransaction, updateAssetDetail, repairAsset, createAssetsManual} from "../controllers/AssetTransactionController.js";

const router = Router();

router.use(authenticate);

// Admin & user boleh melihat
router.get("/options", getAssetTransactionOptions);
router.get("/", getAssets);

// Hanya admin yang boleh mencatat transaksi IN / OUT
router.post("/", authorizeRoles("admin"), createAssetTransaction);

// Tambah aset baru secara manual (barang datang dari supplier), hanya admin
router.post("/manual", authorizeRoles("admin"), createAssetsManual);

// Hanya admin yang boleh mengubah detail aset (merk/tipe, SN, FU, PO, PR, dll)
router.put("/:assetId", authorizeRoles("admin"), updateAssetDetail);

// Repair: mulai (Rusak -> Repair) atau selesai (Repair -> Available / Rusak), hanya admin
router.post("/:assetId/repair", authorizeRoles("admin"), repairAsset);

export default router;