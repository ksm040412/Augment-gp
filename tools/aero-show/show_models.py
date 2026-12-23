"""에어로 필드 모델 목록과 색 (개발용). 이름 뒤 '-far' 는 먼 구역용 단순 모델이다."""
import field as F
import planes as P

COLORS = dict(
    white=0xf2f3ee, cream=0xf1e4c6, grey=0xb4bfc3, steel=0x71848c, roof=0x9fabb0, dark=0x2f4049, orange=0xf07a22, yellow=0xf7c325, black=0x22282c, concrete=0xb9b8b0, inner=0x55666d,
    belly=0xc8d2d6, red=0xdf3a2c, lamp=0xffefc0, iron=0x434f56, blue=0x2872c4, green=0x3fa055, skin=0xd9a07c, pink=0xf29bb8, violet=0x9a6fd0, stone=0xdccfb6, conc=0xbdbcb4, concd=0x98988f, concl=0xdcdbd2,
    wood=0xb98a50, woodd=0x7e5c38, bark=0x6b5138, leaf0=0x3f8a35, leaf1=0x7cbb3e, leaf2=0xb7c653, leafd=0x2f6f37, rooft=0xc4583a, snow=0xf4f8fa,
    hill0=0x3f8b48, hill1=0x58a24b, hill2=0x7ab653, hill3=0x347a4c, rock0=0x9aa38a, blue0=0x4a83a0, blue1=0x5f98b0, blue2=0x7bb0c0, rock1=0xa3bccb,
    k_white=0xf6f7f3, k_belly=0xc3ced4, k_red=0xdb3527, k_olive=0x66793f, k_navy=0x2f5f94, k_silver=0xd3dade, k_yellow=0xf7c325, k_stripe=0xf2f3ee, k_orange=0xf07a22,
    s_silver=0xdbe2e6, s_mid=0xa3b1b8, s_dark=0x65737b, s_copper=0xd58449,
    c_wall=0xc6d0d3, c_roof=0x8fa3ad, c_white=0xeff2ef, c_teal=0x1f9aa0, c_navy=0x1f4668, c_red=0xd13c2e, c_door=0x4f86a8,
    p_pane=0x2f5f7c, p_sky=0x9fd3ea,
    g_lamp=0xffe9ad, g_blue=0x2f7dff, g_red=0xee3a2e, g_white=0xffffff, g_yellow=0xffc928, g_green=0x35b45a, g_orange=0xff8a1e)

GREEN, HAZY = ('hill0', 'hill3', 'hill1', 'hill2'), ('blue0', 'blue1', 'blue0', 'blue2')
warbird = lambda b, n: (lambda m, far=False: P.warbird(m, far, b, n))
PAIRS = dict(
    airliner=P.airliner, twinprop=P.twinprop, light=P.light, warbird=warbird('olive', 'yellow'), warbirdb=warbird('navy', 'red'), warbirds=warbird('silver', 'orange'), biplane=P.biplane, jet=P.jet, heli=P.heli, monument=P.monument,
    hangar=F.hangar(True), hangarc=F.hangar(False), pit=F.pit, stand=F.stand, bleacher=F.bleacher, tower=F.tower, terminal=F.terminal, concourse=F.concourse, tanks=F.tanks, firehouse=F.firehouse,
    office=F.office, shed=F.shed, enginestand=F.enginestand, radar=F.radar, windsock=F.windsock, approach=F.approach, localizer=F.localizer,
    signa=F.sign('A 1', 'yellow', 'black'), signb=F.sign('B 09', 'red', 'white'), signc=F.sign('27', 'black', 'yellow'),
    fueltruck=F.fueltruck, baggage=F.baggage, stairs=F.stairs, catering=F.catering, pushback=F.pushback, bus=F.bus, firetruck=F.firetruck, flood=F.flood,
    feather=F.feather, bunting=F.bunting, tent=F.tent, stall=F.stall, crowd=F.crowd(21), crowdb=F.crowd(34, 9), tree=F.tree(3), pine=F.tree(5, True))
TRIM = dict(edgelight=F.edgelight, bluelight=F.bluelight, papi=F.papi, power=F.power, barrier=F.barrier, crew=F.crew, flowera=F.flowers('white'), flowerb=F.flowers('pink'), flowerc=F.flowers('gold'), tuft=F.tuft)
BACK = dict(flight=P.flight, balloona=F.balloon(0), balloonb=F.balloon(1), balloonc=F.balloon(2), ridgea=F.ridge(1, 460, 78, 170, GREEN, 'rock0'), ridgeb=F.ridge(2, 420, 60, 150, GREEN, 'rock0'),
            peaka=F.ridge(3, 640, 170, 220, HAZY, 'rock1', True), peakb=F.ridge(4, 600, 135, 220, HAZY, 'rock1', True), woods=F.woods, farm=F.farm)
MODELS = {}
for _n, _f in PAIRS.items():
    MODELS[_n] = _f
    MODELS[_n + '-far'] = (lambda f: lambda m: f(m, far=True))(_f)
MODELS.update(TRIM)
MODELS.update(BACK)
