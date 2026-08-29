import * as migration_20250929_111647 from './20250929_111647';
import * as migration_20260819_155024 from './20260819_155024';
import * as migration_20260820_124556_own_frontend_fields from './20260820_124556_own_frontend_fields';
import * as migration_20260820_192545_add_thumbnail_scrub_images from './20260820_192545_add_thumbnail_scrub_images';
import * as migration_20260820_200011_add_project_layout_controls from './20260820_200011_add_project_layout_controls';
import * as migration_20260820_203751_add_homepage_layout_controls from './20260820_203751_add_homepage_layout_controls';
import * as migration_20260821_180000_add_drift_visual_overrides from './20260821_180000_add_drift_visual_overrides';
import * as migration_20260821_190000_add_motion_settings from './20260821_190000_add_motion_settings';
import * as migration_20260822_020201_add_gallery_pair_slot_and_scale from './20260822_020201_add_gallery_pair_slot_and_scale';
import * as migration_20260822_210950_add_index_layouts from './20260822_210950_add_index_layouts';
import * as migration_20260823_000000_repair_index_layout_foreign_keys from './20260823_000000_repair_index_layout_foreign_keys';
import * as migration_20260823_010000_repair_category_media_foreign_keys from './20260823_010000_repair_category_media_foreign_keys';

export const migrations = [
  {
    up: migration_20250929_111647.up,
    down: migration_20250929_111647.down,
    name: '20250929_111647',
  },
  {
    up: migration_20260819_155024.up,
    down: migration_20260819_155024.down,
    name: '20260819_155024',
  },
  {
    up: migration_20260820_124556_own_frontend_fields.up,
    down: migration_20260820_124556_own_frontend_fields.down,
    name: '20260820_124556_own_frontend_fields',
  },
  {
    up: migration_20260820_192545_add_thumbnail_scrub_images.up,
    down: migration_20260820_192545_add_thumbnail_scrub_images.down,
    name: '20260820_192545_add_thumbnail_scrub_images',
  },
  {
    up: migration_20260820_200011_add_project_layout_controls.up,
    down: migration_20260820_200011_add_project_layout_controls.down,
    name: '20260820_200011_add_project_layout_controls',
  },
  {
    up: migration_20260820_203751_add_homepage_layout_controls.up,
    down: migration_20260820_203751_add_homepage_layout_controls.down,
    name: '20260820_203751_add_homepage_layout_controls',
  },
  {
    up: migration_20260821_180000_add_drift_visual_overrides.up,
    down: migration_20260821_180000_add_drift_visual_overrides.down,
    name: '20260821_180000_add_drift_visual_overrides',
  },
  {
    up: migration_20260821_190000_add_motion_settings.up,
    down: migration_20260821_190000_add_motion_settings.down,
    name: '20260821_190000_add_motion_settings',
  },
  {
    up: migration_20260822_020201_add_gallery_pair_slot_and_scale.up,
    down: migration_20260822_020201_add_gallery_pair_slot_and_scale.down,
    name: '20260822_020201_add_gallery_pair_slot_and_scale',
  },
  {
    up: migration_20260822_210950_add_index_layouts.up,
    down: migration_20260822_210950_add_index_layouts.down,
    name: '20260822_210950_add_index_layouts'
  },
  {
    up: migration_20260823_000000_repair_index_layout_foreign_keys.up,
    down: migration_20260823_000000_repair_index_layout_foreign_keys.down,
    name: '20260823_000000_repair_index_layout_foreign_keys',
  },
  {
    up: migration_20260823_010000_repair_category_media_foreign_keys.up,
    down: migration_20260823_010000_repair_category_media_foreign_keys.down,
    name: '20260823_010000_repair_category_media_foreign_keys',
  },
];
