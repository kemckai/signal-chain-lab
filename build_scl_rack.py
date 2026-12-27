#!/usr/bin/env python3
"""Generate the native Ableton Live 12.4 'SCL Pedalboard.adg' Audio Effect Rack."""

import copy
import gzip
import os
import xml.etree.ElementTree as ET

CORE = "/Applications/Ableton Live 12 Beta.app/Contents/App-Resources/Core Library"
RACK_TEMPLATE = CORE + "/Racks/Audio Effect Racks/Mixing & Mastering/MS Rack Template.adg"
AUTOFILTER_ADV = CORE + "/Devices/Audio Effects/Auto Filter/Band-pass Spinner.adv"
PEDAL_ADV = CORE + "/Devices/Audio Effects/Pedal/Broken Pedal.adv"
DELAY_ADV = CORE + "/Devices/Audio Effects/Delay/Ambient Spaces/Disharmonics.adv"

OUT_DIR = os.path.expanduser("~/Music/Ableton/User Library/Presets/Audio Effects/Audio Effect Rack")
OUT_PATH = os.path.join(OUT_DIR, "SCL Pedalboard.adg")

MACRO_NAMES = [
    "Chain Order",
    "Wah On",
    "Wah Pos",
    "Wah Intensity",
    "Fuzz On",
    "Fuzz Intensity",
    "Delay On",
    "Delay Time",
    "Delay Feedback",
    "Delay Mix",
]

MACRO_DEFAULTS = [
    0.0,    # 0: Chain Order (zone 0 = Wah -> Fuzz -> Delay)
    127.0,  # 1: Wah On
    63.5,   # 2: Wah Pos
    63.5,   # 3: Wah Intensity
    127.0,  # 4: Fuzz On
    80.0,   # 5: Fuzz Intensity
    127.0,  # 6: Delay On
    40.0,   # 7: Delay Time
    50.0,   # 8: Delay Feedback
    63.5,   # 9: Delay Mix
]

CHAINS = [
    (0, "0: Wah-Fuzz-Delay", ("wah", "fuzz", "delay")),
    (1, "1: Wah-Delay-Fuzz", ("wah", "delay", "fuzz")),
    (2, "2: Fuzz-Wah-Delay", ("fuzz", "wah", "delay")),
    (3, "3: Fuzz-Delay-Wah", ("fuzz", "delay", "wah")),
    (4, "4: Delay-Wah-Fuzz", ("delay", "wah", "fuzz")),
    (5, "5: Delay-Fuzz-Wah", ("delay", "fuzz", "wah")),
]


def load_xml(gz_path):
    with gzip.open(gz_path, "rb") as f:
        return ET.fromstring(f.read())


def make_key_midi(macro_idx):
    km = ET.Element("KeyMidi")
    ET.SubElement(km, "PersistentKeyString", {"Value": ""})
    ET.SubElement(km, "IsNote", {"Value": "false"})
    ET.SubElement(km, "Channel", {"Value": "16"})
    ET.SubElement(km, "NoteOrController", {"Value": str(macro_idx)})
    ET.SubElement(km, "LowerRangeNote", {"Value": "-1"})
    ET.SubElement(km, "UpperRangeNote", {"Value": "-1"})
    ET.SubElement(km, "ControllerMapMode", {"Value": "0"})
    return km


def attach_key_midi(param_el, macro_idx):
    old = param_el.find("KeyMidi")
    if old is not None:
        param_el.remove(old)
    # Insert right after LomId if present, else at index 0
    insert_idx = 0
    for i, child in enumerate(list(param_el)):
        if child.tag == "LomId":
            insert_idx = i + 1
            break
    param_el.insert(insert_idx, make_key_midi(macro_idx))


def set_manual(dev, tag, value):
    el = dev.find(tag)
    if el is None:
        raise KeyError(f"Missing element {tag} on {dev.tag}")
    man = el.find("Manual")
    if man is None:
        raise KeyError(f"Missing Manual on {dev.tag}/{tag}")
    man.set("Value", str(value))
    return el


def set_value(parent, tag, value):
    el = parent.find(tag)
    if el is None:
        raise KeyError(f"Missing element {tag} on {parent.tag}")
    el.set("Value", str(value))
    return el


def map_continuous(dev, tag, macro_idx, min_val, max_val, manual_val=None):
    el = dev.find(tag)
    if el is None:
        raise KeyError(f"Missing element {tag} on {dev.tag}")
    if manual_val is not None:
        el.find("Manual").set("Value", str(manual_val))
    attach_key_midi(el, macro_idx)
    rng = el.find("MidiControllerRange")
    if rng is None:
        rng = ET.SubElement(el, "MidiControllerRange")
        ET.SubElement(rng, "Min", {"Value": str(min_val)})
        ET.SubElement(rng, "Max", {"Value": str(max_val)})
    else:
        rng.find("Min").set("Value", str(min_val))
        rng.find("Max").set("Value", str(max_val))


def map_on_off(dev, tag, macro_idx, manual_val="true"):
    el = dev.find(tag)
    if el is None:
        raise KeyError(f"Missing element {tag} on {dev.tag}")
    el.find("Manual").set("Value", manual_val)
    attach_key_midi(el, macro_idx)
    thr = el.find("MidiCCOnOffThresholds")
    if thr is None:
        thr = ET.SubElement(el, "MidiCCOnOffThresholds")
        ET.SubElement(thr, "Min", {"Value": "64"})
        ET.SubElement(thr, "Max", {"Value": "127"})
    else:
        thr.find("Min").set("Value", "64")
        thr.find("Max").set("Value", "127")


def strip_all_key_midi(el):
    for parent in el.iter():
        for km in list(parent.findall("KeyMidi")):
            parent.remove(km)


def make_wah_device(af_template):
    dev = copy.deepcopy(af_template)
    strip_all_key_midi(dev)
    set_value(dev, "UserName", "Wah")
    set_value(dev, "ShouldShowPresetName", "true")
    set_value(dev, "Annotation", "Dunlop Cry Baby Wah (Auto Filter)")
    set_value(dev, "IsExpanded", "true")

    # Band-pass (2), 12 dB slope (0), OSR circuit (1), Drive 4 dB (~4/24 = 0.16667)
    set_manual(dev, "Filter_Type", 2)
    set_manual(dev, "Filter_Slope", 0)
    set_manual(dev, "Filter_Circuit", 3)
    set_manual(dev, "Output", 1)
    set_manual(dev, "Filter_Drive", 0.16666667)
    set_manual(dev, "Lfo_Amount", 0)
    set_manual(dev, "Envelope_Amount", 0)
    set_manual(dev, "DryWet", 1)

    # Macros: 1=Wah On, 2=Wah Pos (350 Hz - 2200 Hz), 3=Wah Intensity (35% - 75%)
    map_on_off(dev, "On", 1, "true")
    map_continuous(dev, "Filter_Frequency", 2, 350, 2200, 900)
    map_continuous(dev, "Filter_Resonance", 3, 0.35, 0.75, 0.55)
    return dev


def make_fuzz_device(pedal_template):
    dev = copy.deepcopy(pedal_template)
    strip_all_key_midi(dev)
    set_value(dev, "UserName", "Fuzz")
    set_value(dev, "ShouldShowPresetName", "true")
    set_value(dev, "Annotation", "Death By Audio Fuzz War (Pedal)")
    set_value(dev, "IsExpanded", "true")

    # Mode: Fuzz (2), Sub ON, Bass 60% (+0.2), Mid 45% (-0.1), Treble 65% (+0.3), Dry/Wet 100%, Output -6 dB
    set_manual(dev, "Type", 2)
    set_manual(dev, "Sub", "true")
    set_manual(dev, "Bass", 0.2)
    set_manual(dev, "Mid", -0.1)
    set_manual(dev, "Treble", 0.3)
    set_manual(dev, "DryWet", 1)
    set_manual(dev, "Output", -6)

    # Macros: 4=Fuzz On, 5=Fuzz Intensity (Gain 30% - 100%)
    map_on_off(dev, "On", 4, "true")
    map_continuous(dev, "Gain", 5, 0.3, 1.0, 0.75)
    return dev


def make_delay_device(delay_template):
    dev = copy.deepcopy(delay_template)
    strip_all_key_midi(dev)
    set_value(dev, "UserName", "Delay")
    set_value(dev, "ShouldShowPresetName", "true")
    set_value(dev, "Annotation", "IdiotBox Quickstep Momentary Delay (Delay)")
    set_value(dev, "IsExpanded", "true")

    # Sync OFF, Link ON, Repitch (0), Filter ON (1.2 kHz, width 3.5)
    set_manual(dev, "DelayLine_SyncL", "false")
    set_manual(dev, "DelayLine_SyncR", "false")
    set_manual(dev, "DelayLine_Link", "true")
    set_manual(dev, "DelayLine_PingPong", "false")
    set_manual(dev, "DelayLine_SmoothingMode", 0)
    set_manual(dev, "Filter_On", "true")
    set_manual(dev, "Filter_Frequency", 1200)
    set_manual(dev, "Filter_Bandwidth", 3.5)
    set_manual(dev, "Modulation_AmountTime", 0)
    set_manual(dev, "Modulation_AmountFilter", 0)
    set_manual(dev, "Freeze", "false")

    # Macros: 6=Delay On, 7=Delay Time (40ms - 420ms), 8=Delay Feedback (15% - 82%), 9=Delay Mix (0% - 60%)
    map_on_off(dev, "On", 6, "true")
    map_continuous(dev, "DelayLine_TimeL", 7, 0.04, 0.42, 0.16)
    map_continuous(dev, "Feedback", 8, 0.15, 0.82, 0.42)
    map_continuous(dev, "DryWet", 9, 0.0, 0.6, 0.3)
    return dev


def wrap_device_preset(dev_el, preset_wrapper_template):
    dp = copy.deepcopy(preset_wrapper_template)
    dev_container = dp.find("Device")
    for c in list(dev_container):
        dev_container.remove(c)
    dev_el.set("Id", "0")
    dev_container.append(dev_el)
    return dp


def main():
    rack_root = load_xml(RACK_TEMPLATE)
    af_dev_tpl = list(load_xml(AUTOFILTER_ADV))[0]
    pedal_dev_tpl = list(load_xml(PEDAL_ADV))[0]
    delay_dev_tpl = list(load_xml(DELAY_ADV))[0]

    gdp = rack_root.find("GroupDevicePreset")
    grp = gdp.find("Device").find("AudioEffectGroupDevice")
    strip_all_key_midi(grp)

    # Configure Rack name, UI visibility, and 10 Macros
    set_value(grp, "UserName", "SCL Pedalboard")
    set_value(grp, "ShouldShowPresetName", "true")
    set_value(grp, "Annotation", "Signal Chain Lab 6-order pedalboard rack (Cry Baby Wah, Fuzz War, Quickstep Delay)")
    set_value(grp, "IsExpanded", "true")
    set_value(grp, "AreMacroControlsVisible", "true")
    set_value(grp, "NumVisibleMacroControls", "10")
    set_value(grp, "IsBranchesListVisible", "true")
    set_value(grp, "IsRangesEditorVisible", "true")
    set_value(grp, "AreDevicesVisible", "true")

    for i in range(16):
        dn = grp.find(f"MacroDisplayNames.{i}")
        mc = grp.find(f"MacroControls.{i}")
        md = grp.find(f"MacroDefaults.{i}")
        if i < len(MACRO_NAMES):
            dn.set("Value", MACRO_NAMES[i])
            mc.find("Manual").set("Value", str(MACRO_DEFAULTS[i]))
            if md is not None:
                md.set("Value", str(MACRO_DEFAULTS[i]))
        else:
            dn.set("Value", f"Macro {i + 1}")
            mc.find("Manual").set("Value", "0")

    # Map ChainSelector to Macro 0 ("Chain Order"), range 0..127
    cs = grp.find("ChainSelector")
    cs.find("Manual").set("Value", "0")
    attach_key_midi(cs, 0)
    cs_rng = cs.find("MidiControllerRange")
    cs_rng.find("Min").set("Value", "0")
    cs_rng.find("Max").set("Value", "127")

    # Grab a BranchPreset template and a DevicePreset wrapper template
    bp_container = gdp.find("BranchPresets")
    branch_tpl = copy.deepcopy(list(bp_container)[0])
    dev_preset_tpl = copy.deepcopy(list(branch_tpl.find("DevicePresets"))[0])

    # Clear existing branches and build all 6 chains
    for old_b in list(bp_container):
        bp_container.remove(old_b)

    for idx, chain_name, order in CHAINS:
        br = copy.deepcopy(branch_tpl)
        strip_all_key_midi(br)
        br.set("Id", str(idx))
        br.find("Name").set("Value", chain_name)
        br.find("IsSoloed").set("Value", "false")

        # Single-number Chain Selector zone
        bsr = br.find("BranchSelectorRange")
        bsr.find("Min").set("Value", str(idx))
        bsr.find("Max").set("Value", str(idx))
        bsr.find("CrossfadeMin").set("Value", str(idx))
        bsr.find("CrossfadeMax").set("Value", str(idx))

        # Populate devices in exact order
        dps = br.find("DevicePresets")
        for old_dp in list(dps):
            dps.remove(old_dp)

        makers = {
            "wah": lambda: make_wah_device(af_dev_tpl),
            "fuzz": lambda: make_fuzz_device(pedal_dev_tpl),
            "delay": lambda: make_delay_device(delay_dev_tpl),
        }
        for d_idx, pedal_key in enumerate(order):
            dev = makers[pedal_key]()
            dp = wrap_device_preset(dev, dev_preset_tpl)
            dp.set("Id", str(d_idx))
            dps.append(dp)

        bp_container.append(br)

    os.makedirs(OUT_DIR, exist_ok=True)
    xml_bytes = ET.tostring(rack_root, encoding="utf-8", xml_declaration=True)
    with gzip.open(OUT_PATH, "wb") as f:
        f.write(xml_bytes)

    print(f"WROTE {OUT_PATH} ({os.path.getsize(OUT_PATH)} bytes gzipped, {len(xml_bytes)} bytes xml)")


if __name__ == "__main__":
    main()
