import type { ComponentType } from 'react';
import { TanamanScene } from './scenes/tanaman.js';
import { Scene_palang } from './scenes/palang.js';
import { Scene_lalu_lintas } from './scenes/lalu-lintas.js';
import { Scene_cuaca } from './scenes/cuaca.js';
import { Scene_kipas } from './scenes/kipas.js';
import { Scene_rover } from './scenes/rover.js';
import { Scene_alarm } from './scenes/alarm.js';
import { Scene_lorong } from './scenes/lorong.js';
import { Scene_papan_lcd } from './scenes/papan-lcd.js';
import { Scene_oled } from './scenes/oled.js';
import { Scene_rgb } from './scenes/rgb.js';

export const SCENES: Record<string, ComponentType> = {
  'penyiram-tanaman': TanamanScene,
  'palang-parkir': Scene_palang,
  'lalu-lintas': Scene_lalu_lintas,
  'stasiun-cuaca': Scene_cuaca,
  'kipas-otomatis': Scene_kipas,
  'robot-penghindar': Scene_rover,
  'alarm-lemari': Scene_alarm,
  'lampu-lorong': Scene_lorong,
  'papan-lcd': Scene_papan_lcd,
  'layar-oled': Scene_oled,
  'lampu-rgb': Scene_rgb,
};
