import { add, ard, At, Arduino3D, Box, Cable, Cyl, Lcd3D, Plank, type V3 } from '../kit.js';

const ARD: V3 = [26, 1.2, 6];
const BOARD: V3 = [0, 18, 0];
const LCD: V3 = [BOARD[0], BOARD[1], BOARD[2] + 1.6];

export function Scene_papan_lcd() {
  const pin = (k: number): V3 => add(BOARD, [-3.6 + k * 2.4, -2.9, -1.4]);
  return (
    <>
      <At s={0}>
        <Plank w={74} d={34} at={[8, 0, 0]} />
        {[-14, 14].map((x) => <Box key={x} size={[2, 20, 2]} at={[x, 11.2, 0]} color="#7a4f26" />)}
      </At>
      <At s={1}>
        <Box size={[34, 14, 2]} at={[BOARD[0], BOARD[1], BOARD[2] - 0.2]} color="#f4efe2" rough={0.7} />
        <Box size={[36, 2.2, 3]} at={[BOARD[0], BOARD[1] + 8.4, BOARD[2]]} color="#c0392b" />
        {[-14, -7, 0, 7, 14].map((x) => <Box key={x} size={[3.5, 2.4, 3.1]} at={[x, BOARD[1] + 8.5, BOARD[2]]} color="#f4f4f0" />)}
      </At>
      <At s={2}>
        <group position={LCD} scale={2.6}><Lcd3D id="lcd" /></group>
      </At>
      <At s={3}><Arduino3D at={ARD} /></At>
      <At s={4}>
        {(['GND1', '5V', 'A4', 'A5'] as const).map((p, k) => (
          <Cable key={p} from={pin(k)} to={ard(p, ARD)} color={['#1f252b', '#d6342c', '#1f6fd1', '#2b8a3e'][k]} r={0.1} lift={2}
            via={[add(pin(k), [0, -2, -2.5]), [14 + k, 6, -2.5 + k], [ARD[0] - 6, 3, 8 + k * 0.4]]} />
        ))}
      </At>
      <At s={5}>
        <Cable from={add(ARD, [-3.8, 1.3, 0])} to={[ARD[0] - 3, 0.5, ARD[2] + 14]} via={[[ARD[0] - 4, 0.5, ARD[2] + 6]]} color="#2a2f35" r={0.2} />
      </At>
    </>
  );
}
