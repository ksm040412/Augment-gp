"""앞선 시범 모델(tools/aero-models/models.py)을 그대로 가져온다. 이 이름으로만 부른다."""
import importlib.util, os
_s = importlib.util.spec_from_file_location('aero_first', os.path.join(os.path.dirname(os.path.abspath(__file__)), '../aero-models/models.py'))
_m = importlib.util.module_from_spec(_s)
_s.loader.exec_module(_m)
airliner, terminal, tower, fuel_truck = _m.airliner, _m.terminal, _m.tower, _m.fuel_truck
gear_tug, gear_power, gear_floodlight = _m.gear_tug, _m.gear_power, _m.gear_floodlight
hangar, radar = _m._hangar, _m._radar
