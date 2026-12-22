/** Posturas de inicio (a) y final (b) por ejercicio. Coordenadas del lienzo 200 × 160. */
import type { FrontPose, Gear, Illustration, P, SidePose } from './engine'

const S = (hip: P, t: number, hand: P, foot: P, o: Partial<SidePose> = {}): SidePose => ({ v: 's', hip, t, hand, foot, ...o })
const F = (hipY: number, hand: P, foot: P = [11, 143], o: Partial<FrontPose> = {}): FrontPose => ({ v: 'f', hip: [100, hipY], hand, foot, ...o })
const I = (a: Illustration['a'], b: Illustration['b'], ...gear: Gear[]): Illustration => ({ a, b, gear })

// Bases reutilizables
const bench: Gear[] = [['pad', 48, 113, 116, 113], ['post', 56, 116, 56, 149], ['post', 108, 116, 108, 149]]
const incline: Gear[] = [['pad', 106, 117, 126, 117], ['pad', 102, 114, 66, 74], ['post', 112, 119, 112, 149], ['post', 80, 92, 66, 149]]
const seat: Gear[] = [['pad', 82, 114, 108, 114], ['pad', 80, 108, 74, 58], ['post', 92, 116, 92, 149]]
const lie = (hand: P, o: Partial<SidePose> = {}) => S([110, 102], -90, hand, [136, 143], o)
const inc = (hand: P, o: Partial<SidePose> = {}) => S([110, 105], -42, hand, [140, 143], o)
const stand = (hand: P, o: Partial<SidePose> = {}) => S([100, 82], 0, hand, [100, 143], o)
const sit = (hand: P, o: Partial<SidePose> = {}) => S([92, 102], -6, hand, [124, 143], o)
const plank = (hand: P, shY: number, o: Partial<SidePose> = {}): SidePose => {
  // Línea recta de pies a hombros
  const an: P = [42, 139], len = 102, dy = 139 - shY, dx = Math.sqrt(len * len - dy * dy)
  const u: P = [dx / len, -dy / len]
  return S([an[0] + u[0] * 62, an[1] + u[1] * 62], (Math.atan2(u[0], -u[1]) * 180) / Math.PI, hand, an, o)
}
const hinge = (hip: P, t: number, hand: P, o: Partial<SidePose> = {}) => S(hip, t, hand, [100, 143], o)
const squatLow = (hand: P, t = 30, o: Partial<SidePose> = {}) => S([82, 112], t, hand, [100, 143], o)

export const POSES: Record<string, Illustration> = {
  // Pecho
  'press-banca': I(lie([76, 62]), lie([84, 92]), ...bench, ['bar', 'hand']),
  'press-banca-mancuernas': I(lie([74, 62]), lie([84, 93]), ...bench, ['db', 'hand']),
  'press-inclinado-barra': I(inc([92, 36]), inc([98, 68]), ...incline, ['bar', 'hand']),
  'press-inclinado-mancuernas': I(inc([92, 36]), inc([98, 70]), ...incline, ['db', 'hand']),
  'press-suelo-mancuernas': I(S([110, 140], -90, [74, 100], [142, 143]), S([110, 140], -90, [86, 122], [142, 143]), ['db', 'hand']),
  'press-pecho-maquina': I(sit([104, 70]), sit([128, 66]), ...seat, ['post', 150, 40, 150, 149], ['cable', 150, 66, 'hand']),
  'press-pecho-banda': I(stand([112, 54], { foot: [112, 143], foot2: [82, 143] }), stand([140, 50], { foot: [112, 143], foot2: [82, 143] }), ['band', 30, 50, 'hand']),
  flexiones: I(plank([141, 146], 106), plank([136, 146], 132)),
  'flexiones-inclinadas': I(S([92, 104], 48, [130, 113], [48, 139]), S([97, 112], 58, [132, 114], [48, 139]), ['pad', 118, 119, 172, 119], ['post', 128, 122, 128, 149], ['post', 162, 122, 162, 149]),
  'flexiones-rodillas': I(S([84, 127], 62, [122, 147], [40, 124], { kb: 1 }), S([88, 132], 80, [120, 147], [40, 124], { kb: 1 })),
  'aperturas-mancuernas': I(F(84, [7, 24], [11, 145], { eb: 1 }), F(84, [54, 46], [11, 145], { eb: 1 }), ['bed', 100, 34, 100, 88], ['db', 'hand']),
  'cruce-poleas': I(F(82, [52, 46]), F(82, [4, 58], [11, 143], { eb: 1 }), ['cable', 186, 36, 'hand'], ['post', 186, 20, 186, 149], ['post', 14, 20, 14, 149]),
  'fondos-paralelas': I(S([100, 84], 8, [106, 85], [84, 132], { eb: -1 }), S([96, 100], 22, [112, 85], [78, 140], { eb: -1 }), ['post', 60, 88, 150, 88], ['post', 66, 88, 66, 149], ['post', 144, 88, 144, 149]),
  // Espalda
  'remo-barra': I(hinge([84, 88], 62, [120, 110]), hinge([84, 88], 62, [104, 90]), ['bar', 'hand']),
  'remo-mancuerna': I(S([76, 88], 74, [114, 118], [70, 143], { hand2: [126, 111], foot2: [52, 112], kb2: 1 }), S([76, 88], 74, [96, 94], [70, 143], { hand2: [126, 111], foot2: [52, 112], kb2: 1 }), ['pad', 70, 121, 140, 121], ['post', 84, 124, 84, 149], ['post', 132, 124, 132, 149], ['db', 'hand']),
  'remo-pecho-apoyado': I(S([80, 100], 48, [112, 112], [50, 142]), S([80, 100], 48, [96, 92], [50, 142]), ['pad', 88, 112, 126, 78], ['post', 100, 102, 100, 149], ['post', 122, 84, 136, 149], ['db', 'hand']),
  'remo-polea': I(S([78, 118], 14, [126, 94], [132, 134]), S([78, 118], -4, [98, 102], [132, 134]), ['pad', 58, 130, 98, 130], ['post', 78, 132, 78, 149], ['post', 144, 118, 144, 149], ['post', 176, 60, 176, 149], ['cable', 176, 102, 'hand']),
  'remo-maquina': I(S([82, 104], 4, [124, 74], [108, 143]), S([82, 104], 2, [98, 78], [108, 143]), ['pad', 68, 116, 96, 116], ['post', 82, 118, 82, 149], ['pad', 102, 60, 102, 82], ['post', 102, 84, 102, 149], ['post', 160, 40, 160, 149], ['cable', 160, 76, 'hand']),
  'remo-banda': I(stand([138, 62]), stand([110, 68]), ['band', 176, 66, 'hand']),
  'remo-invertido': I(S([88, 124], -72, [58, 72], [146, 141]), S([90, 108], -60, [66, 72], [146, 141]), ['tube', 60, 72], ['post', 60, 72, 60, 149]),
  superman: I(S([96, 140], 90, [176, 143], [34, 142]), S([96, 140], 80, [174, 116], [38, 122])),
  dominadas: I(F(92, [26, 20], [6, 150], { eb: 1 }), F(72, [26, 20], [6, 130], { eb: 1 }), ['post', 40, 18, 160, 18], ['post', 40, 18, 40, 149], ['post', 160, 18, 160, 149]),
  'dominadas-supinas': I(S([100, 100], 0, [104, 20], [90, 148], { eb: 1 }), S([98, 72], -8, [106, 20], [84, 122], { eb: 1 }), ['tube', 104, 20]),
  'jalon-pecho': I(S([88, 106], -4, [98, 28], [116, 143], { eb: 1 }), S([88, 106], -14, [98, 62], [116, 143], { eb: -1 }), ['pad', 70, 118, 102, 118], ['post', 86, 120, 86, 149], ['pad', 108, 92, 120, 92], ['post', 134, 10, 134, 149], ['cable', 104, 10, 'hand']),
  'jalon-banda': I(S([92, 116], 4, [112, 38], [64, 144], { eb: 1, kb: 1 }), S([92, 116], 2, [108, 78], [64, 144], { eb: -1, kb: 1 }), ['band', 124, 12, 'hand']),
  // Hombros
  'press-militar': I(F(82, [21, 42], [11, 143], { eb: 1 }), F(82, [21, 4], [11, 143], { eb: 1 }), ['bar', 'hand']),
  'press-hombro-mancuernas': I(F(82, [30, 32], [11, 143], { eb: 1 }), F(82, [18, 6], [11, 143], { eb: 1 }), ['db', 'hand']),
  'press-hombro-maquina': I(sit([106, 58]), sit([96, 22], { eb: -1 }), ...seat, ['post', 140, 20, 140, 149], ['cable', 140, 40, 'hand']),
  'press-hombro-banda': I(F(82, [26, 40], [11, 143], { eb: 1 }), F(82, [18, 6], [11, 143], { eb: 1 }), ['band', 111, 147, 'hand']),
  'flexiones-pica': I(S([92, 88], 128, [140, 146], [50, 140], { kb: 1 }), S([96, 92], 140, [140, 146], [50, 140], { kb: 1 })),
  'elevaciones-laterales': I(F(82, [24, 84]), F(82, [54, 44]), ['db', 'hand']),
  'elevaciones-laterales-banda': I(F(82, [24, 84]), F(82, [54, 44]), ['band', 104, 147, 'hand']),
  'pajaros-mancuernas': I(hinge([82, 88], 66, [118, 112]), hinge([82, 88], 66, [110, 44], { eb: 1 }), ['db', 'hand']),
  'face-pull': I(stand([138, 38]), stand([114, 34], { eb: 1 }), ['cable', 176, 34, 'hand'], ['post', 176, 16, 176, 149]),
  // Bíceps
  'curl-barra': I(stand([106, 82]), stand([114, 48]), ['bar', 'hand']),
  'curl-mancuernas': I(stand([106, 82]), stand([114, 48]), ['db', 'hand']),
  'curl-martillo': I(stand([104, 82], { hand2: [116, 52] }), stand([116, 52], { hand2: [106, 82] }), ['db', 'hand'], ['db', 'hand2']),
  'curl-inclinado': I(inc([84, 116]), inc([104, 84]), ...incline, ['db', 'hand']),
  'curl-polea': I(stand([110, 80]), stand([116, 50]), ['cable', 160, 144, 'hand'], ['post', 166, 20, 166, 149]),
  'curl-banda': I(stand([108, 81]), stand([115, 49]), ['band', 104, 147, 'hand']),
  // Tríceps
  'extension-polea': I(stand([116, 56]), stand([110, 81]), ['cable', 128, 14, 'hand'], ['post', 150, 12, 150, 149]),
  'extension-mancuerna-cabeza': I(stand([88, 26], { eb: 1 }), stand([104, 2], { eb: 1 }), ['db', 'hand']),
  'press-frances': I(lie([68, 62]), lie([52, 82], { eb: 1 }), ...bench, ['bar', 'hand']),
  'fondos-banco': I(S([98, 104], -4, [84, 101], [146, 142], { eb: 1 }), S([102, 122], -4, [84, 101], [146, 142], { eb: 1 }), ['pad', 40, 108, 86, 108], ['post', 50, 111, 50, 149], ['post', 78, 111, 78, 149]),
  'flexiones-diamante': I(plank([134, 146], 106), plank([130, 146], 131)),
  'extension-banda': I(stand([116, 56]), stand([110, 81]), ['band', 130, 14, 'hand']),
  // Cuádriceps
  'sentadilla-barra': I(stand([108, 50]), squatLow([110, 84], 32), ['bar', 'shoulder']),
  'sentadilla-frontal': I(stand([112, 42], { eb: 1 }), squatLow([112, 72], 18, { eb: 1 }), ['bar', 'chest']),
  'sentadilla-goblet': I(stand([113, 54]), squatLow([114, 84], 24), ['db', 'hand']),
  'sentadilla-kettlebell': I(stand([113, 52]), squatLow([114, 82], 24), ['kb', 'hand']),
  'sentadilla-corporal': I(stand([138, 48]), squatLow([142, 78], 30)),
  prensa: I(S([80, 122], -48, [84, 118], [126, 80]), S([80, 122], -48, [84, 118], [108, 92]), ['pad', 70, 128, 44, 96], ['pad', 74, 134, 92, 134], ['post', 60, 118, 60, 149], ['roll', 'foot'], ['post', 100, 149, 160, 56]),
  'extension-cuadriceps': I(S([84, 102], -8, [82, 110], [118, 140]), S([84, 102], -8, [82, 110], [145, 98]), ['pad', 74, 114, 108, 114], ['pad', 72, 106, 66, 62], ['post', 90, 116, 90, 149], ['roll', 'foot']),
  'sentadilla-bulgara': I(S([98, 84], 6, [100, 125], [112, 143], { foot2: [54, 110], kb2: 1 }), S([92, 106], 14, [100, 142], [114, 143], { foot2: [52, 110], kb2: 1 }), ['pad', 28, 116, 58, 116], ['post', 36, 119, 36, 149], ['db', 'hand']),
  'zancadas-mancuernas': I(stand([102, 84]), S([98, 108], 4, [100, 142], [124, 143], { foot2: [60, 138], kb2: 1 }), ['db', 'hand']),
  'zancada-atras': I(stand([106, 80]), S([98, 108], 4, [114, 82], [124, 143], { foot2: [60, 138], kb2: 1 })),
  'subida-banco': I(S([92, 86], 14, [104, 84], [118, 128], { foot2: [90, 144] }), S([116, 68], 2, [122, 70], [118, 128], { foot2: [100, 122] }), ['pad', 104, 134, 152, 134], ['post', 112, 137, 112, 149], ['post', 144, 137, 144, 149]),
  // Isquios
  'peso-muerto': I(hinge([78, 102], 52, [112, 118]), stand([106, 83]), ['bar', 'hand']),
  'peso-muerto-rumano': I(stand([106, 83]), hinge([80, 86], 68, [112, 112]), ['bar', 'hand']),
  'rumano-mancuernas': I(stand([106, 83]), hinge([80, 86], 68, [112, 112]), ['db', 'hand']),
  'rumano-kettlebell': I(hinge([78, 98], 54, [108, 116]), stand([106, 83]), ['kb', 'hand']),
  'curl-femoral': I(S([96, 108], 90, [150, 124], [34, 110]), S([96, 108], 90, [150, 124], [58, 80], { kb: 1 }), ['pad', 62, 118, 146, 118], ['post', 74, 121, 74, 149], ['post', 134, 121, 134, 149], ['roll', 'foot']),
  'curl-femoral-deslizante': I(S([92, 122], -68, [82, 144], [124, 143]), S([92, 128], -73, [82, 144], [152, 143])),
  // Glúteos
  'hip-thrust': I(S([98, 126], -56, [102, 122], [130, 143]), S([98, 102], -86, [96, 98], [130, 143]), ['pad', 34, 112, 62, 112], ['post', 42, 115, 42, 149], ['post', 56, 115, 56, 149], ['bar', 'hip']),
  'puente-gluteo': I(S([94, 138], -90, [92, 146], [124, 143]), S([92, 116], -62, [92, 146], [124, 143])),
  'puente-una-pierna': I(S([94, 138], -90, [92, 146], [124, 143], { foot2: [150, 112] }), S([92, 116], -62, [92, 146], [124, 143], { foot2: [146, 86] })),
  'patada-polea': I(S([96, 82], 16, [138, 66], [104, 142], { foot2: [96, 143] }), S([96, 82], 24, [140, 68], [48, 118], { foot2: [96, 143] }), ['cable', 160, 142, 'foot'], ['post', 150, 60, 150, 149]),
  // Pantorrillas
  'elevacion-talones': I(S([100, 80], 0, [118, 60], [98, 141], { toe: [11, 1] }), S([100, 68], 0, [118, 48], [98, 129], { toe: [9, 12] }), ['pad', 100, 145, 124, 145], ['post', 134, 30, 134, 149]),
  'elevacion-talones-mancuernas': I(S([100, 80], 0, [101, 81], [98, 141], { toe: [11, 1] }), S([100, 68], 0, [101, 69], [98, 129], { toe: [9, 12] }), ['pad', 100, 145, 124, 145], ['db', 'hand']),
  'elevacion-talones-maquina': I(S([100, 80], 0, [116, 40], [98, 141], { toe: [11, 1] }), S([100, 68], 0, [116, 28], [98, 129], { toe: [9, 12] }), ['pad', 100, 145, 124, 145], ['post', 140, 16, 140, 149], ['cable', 140, 30, 'shoulder'], ['roll', 'shoulder']),
  // Core
  plancha: I(S([98, 124], 80, [156, 146], [38, 139], { eb: -1 }), S([98, 122], 78, [156, 146], [38, 139], { eb: -1 })),
  'plancha-lateral': I(S([92, 138], 76, [150, 147], [32, 146], { hand2: [100, 128] }), S([92, 126], 68, [150, 147], [32, 146], { hand2: [126, 72], eb2: 1 })),
  'bicho-muerto': I(S([106, 140], -90, [66, 100], [134, 110], { hand2: [66, 100], foot2: [134, 110] }), S([106, 140], -90, [32, 128], [134, 110], { hand2: [66, 100], foot2: [166, 134] })),
  'bird-dog': I(S([80, 112], 82, [122, 146], [50, 144], { hand2: [120, 146], foot2: [50, 144], kb: 1 }), S([80, 112], 82, [160, 100], [50, 144], { hand2: [120, 146], foot2: [20, 104], kb: 1 })),
  'elevacion-piernas': I(S([98, 140], -90, [96, 146], [158, 136]), S([98, 140], -90, [96, 146], [112, 80])),
  'crunch-polea': I(S([90, 116], 10, [108, 60], [62, 144], { eb: 1 }), S([90, 118], 62, [140, 92], [62, 144], { eb: 1, h: 30 }), ['cable', 132, 14, 'hand'], ['post', 160, 12, 160, 149]),
  'press-pallof': I(F(82, [2, 56]), F(82, [2, 48], [11, 143], { eb: -1 }), ['post', 184, 20, 184, 149], ['cable', 184, 54, 'chest']),
  // Acondicionamiento
  'swing-kettlebell': I(hinge([78, 92], 62, [92, 110]), stand([138, 52]), ['kb', 'hand']),
  escaladores: I(S([98, 112], 72, [140, 146], [38, 139], { foot2: [100, 134] }), S([98, 112], 72, [140, 146], [100, 134], { foot2: [38, 139] })),
  'saltos-tijera': I(F(82, [24, 84], [8, 143]), F(80, [28, 8], [34, 138], { eb: 1 })),
  'marcha-rodillas': I(S([100, 82], 0, [118, 56], [100, 143], { hand2: [88, 76], foot2: [124, 112] }), S([100, 82], 0, [88, 76], [124, 112], { hand2: [118, 56], foot2: [100, 143] })),
  'paseo-granjero': I(S([98, 83], 2, [102, 84], [116, 142], { foot2: [80, 140] }), S([102, 83], 2, [104, 84], [84, 140], { foot2: [120, 142] }), ['db', 'hand']),
  // Máquinas del Arsenal
  'press-inclinado-maquina': I(inc([104, 60]), inc([112, 32]), ...incline, ['post', 156, 20, 156, 149], ['cable', 156, 40, 'hand']),
  'pec-deck': I(F(100, [50, 62], [14, 146], { eb: 1 }), F(100, [9, 66], [14, 146], { eb: 1 }), ['pad', 78, 118, 122, 118], ['post', 100, 120, 100, 149], ['post', 170, 24, 170, 149], ['post', 30, 24, 30, 149], ['cable', 170, 40, 'hand']),
  'press-banca-smith': I(lie([76, 62]), lie([84, 92]), ...bench, ['post', 80, 14, 80, 149], ['bar', 'hand']),
  'dominada-asistida': I(S([100, 98], 0, [104, 20], [70, 122], { eb: 1 }), S([98, 72], -6, [106, 20], [68, 96], { eb: 1 }), ['tube', 104, 20], ['post', 146, 10, 146, 149], ['post', 104, 20, 146, 20], ['cable', 146, 134, 'foot']),
  'fondos-asistidos': I(S([96, 98], 18, [112, 85], [66, 122], { eb: -1 }), S([100, 82], 8, [106, 85], [70, 106], { eb: -1 }), ['post', 60, 88, 150, 88], ['post', 150, 20, 150, 149], ['cable', 150, 134, 'foot']),
  'curl-maquina': I(sit([124, 78]), sit([112, 50]), ...seat, ['pad', 104, 84, 124, 74], ['post', 118, 82, 118, 149], ['post', 156, 40, 156, 149], ['cable', 156, 110, 'hand']),
  'curl-ez': I(stand([106, 82]), stand([114, 48]), ['bar', 'hand']),
  'extension-triceps-maquina': I(sit([108, 48]), sit([126, 80]), ...seat, ['pad', 104, 88, 122, 80], ['post', 114, 88, 114, 149], ['post', 156, 20, 156, 149], ['cable', 156, 30, 'hand']),
  'hack-squat': I(S([96, 86], -24, [92, 60], [126, 138]), S([82, 112], -24, [80, 88], [126, 138]), ['pad', 78, 128, 44, 44], ['pad', 118, 145, 144, 134], ['post', 60, 84, 60, 149], ['roll', 'shoulder']),
  'sentadilla-smith': I(stand([108, 50]), squatLow([110, 84], 20), ['post', 100, 10, 100, 149], ['bar', 'shoulder']),
  'curl-femoral-sentado': I(S([84, 102], -8, [82, 110], [145, 98]), S([84, 102], -8, [82, 110], [104, 138]), ['pad', 74, 114, 108, 114], ['pad', 72, 106, 66, 62], ['post', 90, 116, 90, 149], ['roll', 'foot']),
  'hip-thrust-maquina': I(S([98, 126], -56, [102, 122], [130, 143]), S([98, 102], -86, [96, 98], [130, 143]), ['pad', 34, 112, 62, 112], ['post', 48, 115, 48, 149], ['post', 160, 40, 160, 149], ['cable', 160, 130, 'hip'], ['roll', 'hip']),
  'abduccion-maquina': I(F(100, [13, 104], [10, 146]), F(100, [13, 104], [46, 140], { kb: 0.8 }), ['pad', 78, 116, 122, 116], ['pad', 86, 56, 114, 56], ['post', 100, 118, 100, 149], ['roll', 'foot']),
  'aduccion-maquina': I(F(100, [13, 104], [46, 140], { kb: 0.8 }), F(100, [13, 104], [10, 146]), ['pad', 78, 116, 122, 116], ['pad', 86, 56, 114, 56], ['post', 100, 118, 100, 149], ['roll', 'foot']),
  cinta: I(S([98, 78], 3, [118, 60], [116, 137], { hand2: [84, 74], foot2: [80, 136] }), S([98, 78], 3, [84, 74], [80, 136], { hand2: [118, 60], foot2: [116, 137] }), ['pad', 56, 146, 146, 146], ['post', 144, 146, 152, 70], ['pad', 138, 68, 154, 68]),
  bicicleta: I(S([84, 88], 22, [128, 68], [104, 138], { foot2: [112, 116] }), S([84, 88], 22, [128, 68], [112, 116], { foot2: [104, 138] }), ['pad', 72, 98, 92, 98], ['post', 82, 100, 92, 149], ['post', 128, 70, 122, 149], ['post', 76, 149, 140, 149], ['tube', 108, 127]),
  eliptica: I(S([98, 78], 4, [126, 56], [118, 134], { hand2: [116, 70], foot2: [78, 138] }), S([98, 78], 4, [116, 70], [78, 138], { hand2: [126, 56], foot2: [118, 134] }), ['pad', 66, 144, 130, 141], ['post', 128, 44, 144, 149], ['tube', 146, 132]),
  escaladora: I(S([98, 72], 8, [124, 66], [112, 122], { foot2: [92, 134] }), S([98, 72], 8, [124, 66], [92, 134], { foot2: [112, 114] }), ['pad', 76, 144, 100, 144], ['pad', 98, 130, 122, 130], ['pad', 120, 116, 144, 116], ['post', 128, 68, 150, 149]),
  'remo-ergometro': I(S([84, 122], 22, [132, 98], [128, 136]), S([68, 122], -14, [86, 96], [128, 136]), ['pad', 56, 134, 96, 134], ['post', 40, 142, 160, 142], ['post', 150, 100, 150, 149], ['cable', 156, 98, 'hand']),
}
