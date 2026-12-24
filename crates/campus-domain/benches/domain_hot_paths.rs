use campus_domain::{
    derive_transaction_lifecycle, Currency, Deadline, Money, TransactionLifecycleInput,
};
use criterion::{black_box, criterion_group, criterion_main, Criterion};

fn lifecycle_input() -> TransactionLifecycleInput<'static> {
    TransactionLifecycleInput {
        status: Some("release_requested"),
        handshake_receipt_buffer: Some("receipt-v1"),
        auto_release_at: Deadline::At(7_200_000),
        payout_status: Some("processing"),
        payout_failure_reason: None,
        refund_status: None,
        payment_method: Some("campus_wallet"),
    }
}

fn benchmark_lifecycle(c: &mut Criterion) {
    let input = lifecycle_input();
    c.bench_function("transaction_lifecycle/inspection_pending", |b| {
        b.iter(|| derive_transaction_lifecycle(black_box(Some(&input)), black_box(1_000)))
    });
}

fn benchmark_money_parse(c: &mut Criterion) {
    c.bench_function("money/parse_ngn_decimal", |b| {
        b.iter(|| Money::parse_major(black_box("125000.75"), black_box(Currency::Ngn)))
    });
}

fn benchmark_money_arithmetic(c: &mut Criterion) {
    let wallet = Money::from_minor_units(15_000_000, Currency::Ngn);
    let debit = Money::from_minor_units(250_000, Currency::Ngn);
    c.bench_function("money/checked_subtract", |b| {
        b.iter(|| black_box(wallet).checked_sub(black_box(debit)))
    });
}

criterion_group!(
    domain_hot_paths,
    benchmark_lifecycle,
    benchmark_money_parse,
    benchmark_money_arithmetic
);
criterion_main!(domain_hot_paths);
