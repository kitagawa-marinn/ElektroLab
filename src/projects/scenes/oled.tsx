import { add, ard, At, Arduino3D, Box, Cable, Cyl, Oled3D, Plank, type V3 } from '../kit.js';

const ARD: V3 = [22, 1.2, 4];
const CASE: V3 = [-4, 0, 0];
const SCREEN: V3 = [CASE[0], 11, CASE[2] + 2.6];

export function Scene_oled() {
  const pin = (k: number): V3 => add(SCREEN, [-1.5 + k * 1, -2.2, -0.4]);
  return (
    <>
      <At s={0}>
        <Plank w={58} d={32} at={[6, 0, 0]} />
        <Box size={[22, 1.6, 14]} at={[CASE[0], 2, CASE[2]]} color="#2b2f35" />
        <Box size={[22, 8, 3]} at={[CASE[0], 5.5, CASE[2] - 3]} color="#394150" rot={[-0.18, 0, 0]} />
      </At>
      <At s={1}>
        <Box size={[22, 14, 3]} at={[CASE[0], 10, CASE[2] - 1.5]} color="#e8523f" rot={[-0.18, 0, 0]} rough={0.4} />
        <Box size={[22, 0.8, 4]} at={[CASE[0], 3.6, CASE[2] + 0.6]} color="#c9422f" />
      </At>
      <At s={2}>
        <group position={SCREEN} rotation={[-0.18, 0, 0]} scale={4.5}><Oled3D id="oled" /></group>
      </At>
      <At s={3}>
        <Arduino3D at={ARD} />
        <Cyl r={2.4} h={3} at={[CASE[0] - 18, 1.8, 6]} color="#d8d8d0" rough={0.4} />
        <Cyl r={2.0} h={2.4} at={[CASE[0] - 18, 2.1, 6]} color="#4b2e1a" />
      </At>
      <At s={4}>
        {(['GND1', '5V', 'A4', 'A5'] as const).map((p, k) => (
          <Cable key={p} from={pin(k)} to={ard(p, ARD)} color={['#1f252b', '#d6342c', '#1f6fd1', '#2b8a3e'][k]} r={0.1} lift={2}
            via={[add(pin(k), [0, -0.2, -2.5]), [CASE[0] + 8 + k, 4, CASE[2] - 5], [ARD[0] - 8, 2, ARD[2] + k * 0.5]]} />
        ))}
      </At>
      <At s={5}>
        <Cable from={add(ARD, [-3.8, 1.3, 0])} to={[ARD[0] - 3, 0.5, ARD[2] + 14]} via={[[ARD[0] - 4, 0.5, ARD[2] + 6]]} color="#2a2f35" r={0.2} />
      </At>
    </>
  );
}
