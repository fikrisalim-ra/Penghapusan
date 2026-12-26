export const TOOL_IDS = {
  SELECT: 'select',
  DIRECT_SELECT: 'direct-select',
  HAND: 'hand',
  MAGIC_WAND: 'magic-wand',
  BRUSH: 'brush',
  ERASER: 'eraser',
  PEN: 'pen',
  SHAPE: 'shape',
  TEXT: 'text',
  CROP: 'crop',
};

// Tool khusus manipulasi mask gambar (Auto-Target layer gambar)
export const AUTO_TARGET_MASK_TOOLS = new Set([
  TOOL_IDS.MAGIC_WAND,
  TOOL_IDS.BRUSH,
  TOOL_IDS.ERASER,
]);

// Semua tool yang mengunci drag/seleksi objek Fabric saat aktif
export const MASK_EDIT_TOOLS = new Set([
  TOOL_IDS.MAGIC_WAND,
  TOOL_IDS.BRUSH,
  TOOL_IDS.ERASER,
  TOOL_IDS.PEN,
  TOOL_IDS.DIRECT_SELECT,
]);

export const TOOLS = [
  {
    id: TOOL_IDS.SELECT,
    label: 'Selection Tool',
    shortcut: 'V',
    description: 'Pilih, geser, scale, putar, dan group layer',
    section: 'navigate',
    phase: 1,
  },
  {
    id: TOOL_IDS.DIRECT_SELECT,
    label: 'Direct Selection',
    shortcut: 'A',
    description: 'Edit anchor point & handle kurva Bézier Pen Tool',
    section: 'navigate',
    phase: 2,
  },
  {
    id: TOOL_IDS.HAND,
    label: 'Hand Tool (Pan)',
    shortcut: 'H',
    description: 'Geser kanvas (atau tahan Space / Middle Click)',
    section: 'navigate',
    phase: 1,
  },
  {
    id: TOOL_IDS.MAGIC_WAND,
    label: 'Magic Wand',
    shortcut: 'W',
    description: 'Hapus atau kembalikan area warna mirip (BFS Flood Fill)',
    section: 'cutout',
    phase: 2,
  },
  {
    id: TOOL_IDS.BRUSH,
    label: 'Restore Brush',
    shortcut: 'B',
    description: 'Kembalikan area terhapus ([ / ] ukuran, X tukar Erase, M overlay)',
    section: 'cutout',
    phase: 2,
  },
  {
    id: TOOL_IDS.ERASER,
    label: 'Erase Brush',
    shortcut: 'E',
    description: 'Hapus pinggiran manual ([ / ] ukuran, X tukar Restore, M overlay)',
    section: 'cutout',
    phase: 2,
  },
  {
    id: TOOL_IDS.PEN,
    label: 'Pen Tool (Dual-Mode)',
    shortcut: 'P',
    description: 'Cutout Mask (jika gambar terpilih) atau Vector Shape baru (jika kosong)',
    section: 'cutout',
    phase: 2,
  },
  {
    id: TOOL_IDS.SHAPE,
    label: 'Shape Tool',
    shortcut: 'U',
    description: 'Buat Rectangle, Rounded Rect, atau Ellipse (Shift: proporsi 1:1)',
    section: 'prep',
    phase: 4,
  },
  {
    id: TOOL_IDS.CROP,
    label: 'Crop Tool',
    shortcut: 'C',
    description: 'Crop layer gambar yang dipilih atau crop artboard (Enter terapkan, Esc batal)',
    section: 'prep',
    phase: 3,
  },
  {
    id: TOOL_IDS.TEXT,
    label: 'Type Tool',
    shortcut: 'T',
    description: 'Klik kanvas untuk tambah teks (Google Fonts CDN & Saved Local Fonts)',
    section: 'prep',
    phase: 3,
  },
];

export const TOOL_BY_SHORTCUT = TOOLS.reduce((acc, tool) => {
  acc[tool.shortcut.toLowerCase()] = tool.id;
  return acc;
}, {});

export const CURRENT_SUPPORTED_PHASE = 4;
