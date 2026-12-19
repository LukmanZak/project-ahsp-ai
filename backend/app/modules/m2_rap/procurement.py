"""Deterministic market procurement conversion rules for Indonesian construction HSD."""

from __future__ import annotations

from decimal import Decimal

from app.modules.m2_rap.schemas import ProcurementRule

REBAR_KG_PER_BAR_12M: dict[int, Decimal] = {
    8: Decimal("4.74"),
    10: Decimal("7.40"),
    12: Decimal("10.66"),
}

# Ordered list of all 74 HSD resource IDs matching hsd_default_jakarta.json
ALL_HSD_RESOURCES: list[tuple[str, str, str]] = [
    ("L.01", "tenaga", "OH"),
    ("L.02", "tenaga", "OH"),
    ("L.03", "tenaga", "OH"),
    ("L.04", "tenaga", "OH"),
    ("L.05", "tenaga", "OH"),
    ("L.06", "tenaga", "OH"),
    ("L.07", "tenaga", "OH"),
    ("L.08", "tenaga", "OH"),
    ("L.09", "tenaga", "OH"),
    ("L.10", "tenaga", "OH"),
    ("M.01", "bahan", "kg"),
    ("M.02", "bahan", "kg"),
    ("M.03", "bahan", "kg"),
    ("M.04", "bahan", "liter"),
    ("M.05", "bahan", "m3"),
    ("M.06", "bahan", "m3"),
    ("M.07", "bahan", "m3"),
    ("M.08", "bahan", "buah"),
    ("M.09", "bahan", "buah"),
    ("M.10", "bahan", "kg"),
    ("M.11", "bahan", "buah"),
    ("M.12", "bahan", "kg"),
    ("M.13", "bahan", "kg"),
    ("M.14", "bahan", "m3"),
    ("M.15", "bahan", "kg"),
    ("M.16", "bahan", "liter"),
    ("M.17", "bahan", "lembar"),
    ("M.18", "bahan", "batang"),
    ("M.19", "bahan", "m3"),
    ("M.20", "bahan", "lembar"),
    ("M.21", "bahan", "m2"),
    ("M.22", "bahan", "m2"),
    ("M.23", "bahan", "m2"),
    ("M.24", "bahan", "kg"),
    ("M.25", "bahan", "buah"),
    ("M.26", "bahan", "kg"),
    ("M.27", "bahan", "kg"),
    ("M.28", "bahan", "kg"),
    ("M.29", "bahan", "kg"),
    ("M.30", "bahan", "lembar"),
    ("M.31", "bahan", "batang"),
    ("M.32", "bahan", "buah"),
    ("M.33", "bahan", "m'"),
    ("M.34", "bahan", "batang"),
    ("M.35", "bahan", "batang"),
    ("M.36", "bahan", "buah"),
    ("M.37", "bahan", "m2"),
    ("M.38", "bahan", "m'"),
    ("M.39", "bahan", "m3"),
    ("M.40", "bahan", "m3"),
    ("M.41", "bahan", "m'"),
    ("M.42", "bahan", "buah"),
    ("M.43", "bahan", "m2"),
    ("M.44", "bahan", "set"),
    ("M.45", "bahan", "set"),
    ("M.46", "bahan", "tube"),
    ("M.47", "bahan", "m'"),
    ("M.48", "bahan", "m'"),
    ("M.49", "bahan", "buah"),
    ("M.50", "bahan", "buah"),
    ("M.51", "bahan", "set"),
    ("M.52", "bahan", "m'"),
    ("M.53", "bahan", "m'"),
    ("M.54", "bahan", "unit"),
    ("M.55", "bahan", "unit"),
    ("M.56", "bahan", "buah"),
    ("M.57", "bahan", "unit"),
    ("M.58", "bahan", "m2"),
    ("M.59", "bahan", "kg"),
    ("M.60", "bahan", "m2"),
    ("M.61", "bahan", "buah"),
    ("M.62", "bahan", "m2"),
    ("M.63", "bahan", "m2"),
    ("M.64", "bahan", "m'"),
    ("M.65", "bahan", "m'"),
    ("M.66", "bahan", "m'"),
    ("M.67", "bahan", "set"),
    ("M.68", "bahan", "buah"),
    ("M.69", "bahan", "unit"),
    ("M.70", "bahan", "kg"),
    ("M.71", "bahan", "batang"),
    ("E.01", "peralatan", "jam"),
    ("E.02", "peralatan", "jam"),
    ("E.03", "peralatan", "jam"),
    ("E.04", "peralatan", "ls"),
    ("E.05", "peralatan", "jam"),
]


def get_procurement_rule(
    resource_id: str,
    base_unit: str,
    resource_type: str,
    cement_bag_kg: int = 50,
    rebar_diameter_mm: int = 10,
) -> ProcurementRule:
    """Returns exact market packaging rule for a given HSD resource."""
    rid = resource_id.strip().upper()

    if rid == "M.01":
        return ProcurementRule(
            resource_id=rid,
            market_unit=f"sak ({cement_bag_kg} kg)",
            pack_size=Decimal(str(cement_bag_kg)),
            conversion_note=f"Kemasan 1 sak semen = {cement_bag_kg} kg",
        )
    if rid == "M.02":
        return ProcurementRule(
            resource_id=rid,
            market_unit="m³",
            pack_size=Decimal("1400"),
            conversion_note="Konversi berat jenis pasir beton ~1.400 kg/m³",
        )
    if rid == "M.03":
        return ProcurementRule(
            resource_id=rid,
            market_unit="m³",
            pack_size=Decimal("1350"),
            conversion_note="Konversi berat jenis kerikil/split ~1.350 kg/m³",
        )
    if rid == "M.04":
        return ProcurementRule(
            resource_id=rid,
            market_unit="m³ (1.000 L)",
            pack_size=Decimal("1000"),
            conversion_note="1 m³ tangki air = 1.000 liter",
        )
    if rid in {"M.05", "M.06", "M.07"}:
        return ProcurementRule(
            resource_id=rid,
            market_unit="m³",
            pack_size=Decimal("1"),
            conversion_note="1 rit colt diesel ≈ 3–4 m³",
        )
    if rid == "M.08":
        return ProcurementRule(
            resource_id=rid,
            market_unit="buah",
            pack_size=Decimal("1"),
            conversion_note="1 rit colt ≈ 2.000–2.500 buah",
        )
    if rid == "M.09":
        return ProcurementRule(
            resource_id=rid,
            market_unit="m³ hebel",
            pack_size=Decimal("83"),
            conversion_note="Standar 1 m³ hebel 60×20×10 cm ≈ 83 buah",
        )
    if rid == "M.10":
        return ProcurementRule(
            resource_id=rid,
            market_unit="sak (40 kg)",
            pack_size=Decimal("40"),
            conversion_note="Kemasan mortar instan 1 sak = 40 kg",
        )
    if rid == "M.11":
        return ProcurementRule(
            resource_id=rid,
            market_unit="buah",
            pack_size=Decimal("1"),
            conversion_note="Pembelian eceran/kubikasi per buah batako",
        )
    if rid == "M.12":
        bar_kg = REBAR_KG_PER_BAR_12M.get(rebar_diameter_mm, Decimal("7.40"))
        return ProcurementRule(
            resource_id=rid,
            market_unit=f"lonjor (Ø{rebar_diameter_mm} · 12 m)",
            pack_size=bar_kg,
            conversion_note=f"1 lonjor besi Ø{rebar_diameter_mm} mm panjang 12 m ≈ {bar_kg} kg",
        )
    if rid in {"M.13", "M.15"}:
        return ProcurementRule(
            resource_id=rid,
            market_unit="kg",
            pack_size=Decimal("1"),
            conversion_note="Pembelian curah per kilogram",
        )
    if rid in {"M.14", "M.40"}:
        return ProcurementRule(
            resource_id=rid,
            market_unit="lembar papan (4 m)",
            pack_size=Decimal("0.016"),
            conversion_note="Estimasi papan 2×20 cm × 4 m = 0,016 m³/lembar",
        )
    if rid == "M.19":
        return ProcurementRule(
            resource_id=rid,
            market_unit="batang kaso (4 m)",
            pack_size=Decimal("0.014"),
            conversion_note="Kaso 5×7 cm × 4 m = 0,014 m³/batang",
        )
    if rid == "M.39":
        return ProcurementRule(
            resource_id=rid,
            market_unit="batang balok (4 m)",
            pack_size=Decimal("0.0384"),
            conversion_note="Balok 8×12 cm × 4 m = 0,0384 m³/batang",
        )
    if rid == "M.16":
        return ProcurementRule(
            resource_id=rid,
            market_unit="liter",
            pack_size=Decimal("1"),
            conversion_note="Pembelian per liter/jerigen",
        )
    if rid in {"M.17", "M.20", "M.30"}:
        return ProcurementRule(
            resource_id=rid,
            market_unit="lembar",
            pack_size=Decimal("1"),
            conversion_note="Pembelian per lembar standar pabrik",
        )
    if rid in {"M.18", "M.31", "M.34", "M.35"}:
        return ProcurementRule(
            resource_id=rid,
            market_unit="batang",
            pack_size=Decimal("1"),
            conversion_note="Pembelian per batang standar",
        )
    if rid in {"M.21", "M.23"}:
        return ProcurementRule(
            resource_id=rid,
            market_unit="dus (1 m²)",
            pack_size=Decimal("1"),
            conversion_note="Standar kemasan keramik 1 dus = 1 m²",
        )
    if rid == "M.22":
        return ProcurementRule(
            resource_id=rid,
            market_unit="dus (1,44 m²)",
            pack_size=Decimal("1.44"),
            conversion_note="Isi 4 keping 60×60 cm = 1,44 m²/dus",
        )
    if rid == "M.24":
        return ProcurementRule(
            resource_id=rid,
            market_unit="bungkus (1 kg)",
            pack_size=Decimal("1"),
            conversion_note="Kemasan semen nat 1 kg/bungkus",
        )
    if rid in {"M.25", "M.38"}:
        return ProcurementRule(
            resource_id=rid,
            market_unit="buah",
            pack_size=Decimal("1"),
            conversion_note="Pembelian per buah/pcs",
        )
    if rid in {"M.26", "M.28", "M.29"}:
        return ProcurementRule(
            resource_id=rid,
            market_unit="galon (5 kg)",
            pack_size=Decimal("5"),
            conversion_note="Kemasan pail/galon kecil 5 kg",
        )
    if rid == "M.27":
        return ProcurementRule(
            resource_id=rid,
            market_unit="kaleng (2,5 kg)",
            pack_size=Decimal("2.5"),
            conversion_note="Kemasan kaleng sealer 2,5 kg",
        )
    if rid in {"M.32", "M.36"}:
        return ProcurementRule(
            resource_id=rid,
            market_unit="kotak (100 bh)",
            pack_size=Decimal("100"),
            conversion_note="Kemasan 1 kotak isi 100 buah sekrup",
        )
    if rid == "M.33":
        return ProcurementRule(
            resource_id=rid,
            market_unit="batang (2 m)",
            pack_size=Decimal("2"),
            conversion_note="Panjang 1 batang list profil = 2 m'",
        )
    if rid == "M.37":
        return ProcurementRule(
            resource_id=rid,
            market_unit="lembar",
            pack_size=Decimal("0.77"),
            conversion_note="Luas efektif genteng metal 2×4 daun ≈ 0,77 m²/lembar",
        )
    if rid == "M.41":
        return ProcurementRule(
            resource_id=rid,
            market_unit="batang (6 m)",
            pack_size=Decimal("6"),
            conversion_note="Profil kusen aluminium panjang standar 6 m/batang",
        )
    if rid in {"M.42", "M.49", "M.50", "M.56"}:
        return ProcurementRule(
            resource_id=rid,
            market_unit="buah",
            pack_size=Decimal("1"),
            conversion_note="Pembelian eceran per unit/buah",
        )
    if rid in {"M.44", "M.45", "M.51"}:
        return ProcurementRule(
            resource_id=rid,
            market_unit="set",
            pack_size=Decimal("1"),
            conversion_note="Pembelian paket 1 set lengkap",
        )
    if rid in {"M.54", "M.55", "M.57"}:
        return ProcurementRule(
            resource_id=rid,
            market_unit="unit",
            pack_size=Decimal("1"),
            conversion_note="Pembelian per unit sanitair / tangki",
        )
    if rid == "M.46":
        return ProcurementRule(
            resource_id=rid,
            market_unit="tube",
            pack_size=Decimal("1"),
            conversion_note="Kemasan 1 tube cartridge sealant",
        )
    if rid == "M.47":
        return ProcurementRule(
            resource_id=rid,
            market_unit="roll (50 m)",
            pack_size=Decimal("50"),
            conversion_note="Kemasan 1 roll kabel NYM = 50 meter",
        )
    if rid == "M.48":
        return ProcurementRule(
            resource_id=rid,
            market_unit="batang (3 m)",
            pack_size=Decimal("3"),
            conversion_note="Panjang 1 batang pipa conduit = 3 meter",
        )
    if rid in {"M.52", "M.53"}:
        return ProcurementRule(
            resource_id=rid,
            market_unit="batang (4 m)",
            pack_size=Decimal("4"),
            conversion_note="Panjang standar 1 batang pipa PVC AW = 4 meter",
        )
    if rid == "M.59":
        return ProcurementRule(
            resource_id=rid,
            market_unit="pail (20 kg)",
            pack_size=Decimal("20"),
            conversion_note="Kemasan pail waterproofing 20 kg",
        )
    if rid in {"M.43", "M.58", "M.60", "M.62"}:
        return ProcurementRule(
            resource_id=rid,
            market_unit="m2",
            pack_size=Decimal("1"),
            conversion_note="Pembelian per meter persegi terpasang",
        )
    if rid in {"M.61", "M.68"}:
        return ProcurementRule(
            resource_id=rid,
            market_unit="buah",
            pack_size=Decimal("1"),
            conversion_note="Pembelian satuan per buah/pcs",
        )
    if rid == "M.63":
        return ProcurementRule(
            resource_id=rid,
            market_unit="roll (50 m2)",
            pack_size=Decimal("50"),
            conversion_note="Kemasan 1 roll aluminium foil bubble = 50 m2",
        )
    if rid == "M.64":
        return ProcurementRule(
            resource_id=rid,
            market_unit="lembar (2,4 m)",
            pack_size=Decimal("2.4"),
            conversion_note="Panjang standar 1 lembar lisplang GRC = 2,4 m'",
        )
    if rid == "M.65":
        return ProcurementRule(
            resource_id=rid,
            market_unit="batang (4 m)",
            pack_size=Decimal("4"),
            conversion_note="Panjang standar 1 batang talang PVC = 4 m'",
        )
    if rid == "M.66":
        return ProcurementRule(
            resource_id=rid,
            market_unit="roll (50 m)",
            pack_size=Decimal("50"),
            conversion_note="Kemasan 1 roll kabel NYM 3x4 = 50 meter",
        )
    if rid == "M.67":
        return ProcurementRule(
            resource_id=rid,
            market_unit="set",
            pack_size=Decimal("1"),
            conversion_note="Paket grounding rod + kabel BC lengkap",
        )
    if rid == "M.69":
        return ProcurementRule(
            resource_id=rid,
            market_unit="unit",
            pack_size=Decimal("1"),
            conversion_note="Pembelian 1 unit pintu + kusen lengkap",
        )
    if rid == "M.70":
        return ProcurementRule(
            resource_id=rid,
            market_unit="kg",
            pack_size=Decimal("1"),
            conversion_note="Pembelian baja profil WF per kilogram (fabrikasi)",
        )
    if rid == "M.71":
        return ProcurementRule(
            resource_id=rid,
            market_unit="batang (6 m)",
            pack_size=Decimal("6"),
            conversion_note="Panjang standar 1 batang hollow galvanis = 6 m",
        )

    if resource_type == "tenaga" or rid.startswith("L."):
        return ProcurementRule(
            resource_id=rid,
            market_unit="OH (Hari Orang)",
            pack_size=Decimal("1"),
            conversion_note="Dibulatkan ke atas per hari kerja untuk anggaran upah",
        )

    if rid in {"E.01", "E.02", "E.03", "E.05"}:
        return ProcurementRule(
            resource_id=rid,
            market_unit="hari sewa (8 jam)",
            pack_size=Decimal("8"),
            conversion_note="Standar sewa alat 1 hari = 8 jam kerja",
        )
    if rid == "E.04":
        return ProcurementRule(
            resource_id=rid,
            market_unit="ls",
            pack_size=Decimal("1"),
            conversion_note="Paket alat bantu lump sum",
        )

    return ProcurementRule(
        resource_id=rid,
        market_unit=base_unit,
        pack_size=Decimal("1"),
        conversion_note="Satuan belanja sama dengan satuan AHSP",
    )


def list_all_procurement_rules(
    cement_bag_kg: int = 50,
    rebar_diameter_mm: int = 10,
) -> list[ProcurementRule]:
    """Lists procurement rules for all built-in HSD resources."""
    return [
        get_procurement_rule(
            resource_id=rid,
            base_unit=unit,
            resource_type=rtype,
            cement_bag_kg=cement_bag_kg,
            rebar_diameter_mm=rebar_diameter_mm,
        )
        for rid, rtype, unit in ALL_HSD_RESOURCES
    ]
