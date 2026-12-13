"""Unit tests proving 100% deterministic math, zero floating-point drift, and auditability."""

from decimal import Decimal
import pytest

from app.core.database import AHSPRepository
from app.modules.m1_ahsp.calculator import DeterministicCalculator
from app.modules.m1_ahsp.schemas import BatchCalculationItem, BatchCalculationRequest


@pytest.fixture(scope="module")
def repo() -> AHSPRepository:
    return AHSPRepository()


@pytest.fixture(scope="module")
def calc(repo: AHSPRepository) -> DeterministicCalculator:
    return DeterministicCalculator(repo)


def test_all_catalog_items_have_valid_hsd_references(repo: AHSPRepository, calc: DeterministicCalculator) -> None:
    items = repo.list_ahsp_items()
    assert len(items) >= 40
    for item in items:
        res = calc.calculate_item(ahsp_code=item["code"], volume=Decimal("1"))
        assert res.unit_price_hsp > Decimal("0")
        assert res.grand_total > Decimal("0")
        assert res.engine_metadata.deterministic is True
        assert res.engine_metadata.llm_math_used is False


def test_bit_for_bit_repeatability(calc: DeterministicCalculator) -> None:
    baseline = calc.calculate_item(
        ahsp_code="A.4.1.1.8",
        volume=Decimal("12.75"),
        overhead_pct=Decimal("10.0"),
        ppn_pct=Decimal("11.0"),
    )
    for _ in range(50):
        again = calc.calculate_item(
            ahsp_code="A.4.1.1.8",
            volume=Decimal("12.75"),
            overhead_pct=Decimal("10.0"),
            ppn_pct=Decimal("11.0"),
        )
        assert again.model_dump() == baseline.model_dump()


def test_exact_manual_verification_beton_k250(calc: DeterministicCalculator) -> None:
    """Manually verifies Beton K-250 (A.4.1.1.8) against exact Decimal math."""
    res = calc.calculate_item(
        ahsp_code="A.4.1.1.8",
        volume=Decimal("2.5"),
        overhead_pct=Decimal("10"),
        ppn_pct=Decimal("11"),
    )
    # Tenaga: 1.65*145000 + 0.275*185000 + 0.028*210000 + 0.083*230000
    expected_tenaga = (
        Decimal("1.650") * Decimal("145000")
        + Decimal("0.275") * Decimal("185000")
        + Decimal("0.028") * Decimal("210000")
        + Decimal("0.083") * Decimal("230000")
    ).quantize(Decimal("0.01"))
    assert res.subtotal_tenaga == expected_tenaga

    # Bahan: 384*1550 + 692*250 + 1039*290 + 215*50
    expected_bahan = (
        Decimal("384") * Decimal("1550")
        + Decimal("692") * Decimal("250")
        + Decimal("1039") * Decimal("290")
        + Decimal("215") * Decimal("50")
    ).quantize(Decimal("0.01"))
    assert res.subtotal_bahan == expected_bahan

    # Peralatan: 0.5*65000 + 0.25*45000 = 32500 + 11250 = 43750
    assert res.subtotal_peralatan == Decimal("43750.00")

    expected_direct = expected_tenaga + expected_bahan + Decimal("43750.00")
    assert res.direct_cost == expected_direct
    assert res.overhead_profit_amount == (expected_direct * Decimal("0.10")).quantize(Decimal("0.01"))
    assert res.unit_price_hsp == res.direct_cost + res.overhead_profit_amount
    assert res.total_before_tax == (res.unit_price_hsp * Decimal("2.5")).quantize(Decimal("0.01"))


def test_hsd_price_override_updates_result_deterministically(calc: DeterministicCalculator) -> None:
    base = calc.calculate_item(ahsp_code="A.4.4.1.9", volume=Decimal("10"))
    # Override Semen (M.01) from 1550 -> 2000 (+450/kg; coef=11.5 kg/m2 -> +5175/m2 direct cost)
    overridden = calc.calculate_item(
        ahsp_code="A.4.4.1.9",
        volume=Decimal("10"),
        price_overrides={"M.01": Decimal("2000")},
    )
    delta_direct = overridden.direct_cost - base.direct_cost
    assert delta_direct == Decimal("5175.00")
    semen_line = next(x for x in overridden.bahan_items if x.resource_id == "M.01")
    assert semen_line.is_overridden is True
    assert semen_line.unit_price == Decimal("2000.00")


def test_batch_calculation_sums_correctly(calc: DeterministicCalculator) -> None:
    req = BatchCalculationRequest(
        project_name="Renovasi Uji",
        items=[
            BatchCalculationItem(ahsp_code="A.4.1.1.8", volume=Decimal("5")),
            BatchCalculationItem(ahsp_code="A.4.4.1.9", volume=Decimal("25")),
        ],
        overhead_pct=Decimal("10"),
        ppn_pct=Decimal("11"),
    )
    batch = calc.calculate_batch(req)
    assert len(batch.results) == 2
    assert batch.total_before_tax == sum(r.total_before_tax for r in batch.results)
    assert batch.grand_total == batch.total_before_tax + batch.total_ppn
