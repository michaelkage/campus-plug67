//! Currency-safe monetary values represented in integer minor units.
//!
//! Parsing is explicit and rejects excess precision. No floating-point value
//! is accepted at this boundary.

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Currency {
    Ngn,
    Usd,
    Gbp,
}

impl Currency {
    pub const fn minor_unit_scale(self) -> i64 {
        match self {
            Self::Ngn | Self::Usd | Self::Gbp => 100,
        }
    }

    pub const fn code(self) -> &'static str {
        match self {
            Self::Ngn => "NGN",
            Self::Usd => "USD",
            Self::Gbp => "GBP",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Money {
    minor_units: i64,
    currency: Currency,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MoneyError {
    InvalidDecimal,
    ExcessPrecision,
    Overflow,
    CurrencyMismatch,
}

impl Money {
    pub const fn from_minor_units(minor_units: i64, currency: Currency) -> Self {
        Self { minor_units, currency }
    }

    pub fn parse_major(value: &str, currency: Currency) -> Result<Self, MoneyError> {
        let value = value.trim();
        if value.is_empty() {
            return Err(MoneyError::InvalidDecimal);
        }

        let (negative, unsigned) = match value.as_bytes()[0] {
            b'-' => (true, &value[1..]),
            b'+' => (false, &value[1..]),
            _ => (false, value),
        };
        if unsigned.is_empty() {
            return Err(MoneyError::InvalidDecimal);
        }

        let mut parts = unsigned.split('.');
        let whole = parts.next().ok_or(MoneyError::InvalidDecimal)?;
        let fraction = parts.next();
        if parts.next().is_some()
            || whole.is_empty()
            || !whole.bytes().all(|byte| byte.is_ascii_digit())
        {
            return Err(MoneyError::InvalidDecimal);
        }

        let scale = i128::from(currency.minor_unit_scale());
        let whole_value = whole.parse::<i128>().map_err(|_| MoneyError::Overflow)?;
        let major_minor = whole_value.checked_mul(scale).ok_or(MoneyError::Overflow)?;

        let fractional_minor = match fraction {
            None => 0,
            Some(digits)
                if digits.is_empty() || !digits.bytes().all(|byte| byte.is_ascii_digit()) =>
            {
                return Err(MoneyError::InvalidDecimal);
            }
            Some(digits) if digits.len() > 2 => return Err(MoneyError::ExcessPrecision),
            Some(digits) => {
                let parsed = digits.parse::<i128>().map_err(|_| MoneyError::Overflow)?;
                if digits.len() == 1 {
                    parsed * 10
                } else {
                    parsed
                }
            }
        };

        let amount = major_minor.checked_add(fractional_minor).ok_or(MoneyError::Overflow)?;
        let signed = if negative {
            amount.checked_neg().ok_or(MoneyError::Overflow)?
        } else {
            amount
        };
        let minor_units = i64::try_from(signed).map_err(|_| MoneyError::Overflow)?;
        Ok(Self::from_minor_units(minor_units, currency))
    }

    pub const fn minor_units(self) -> i64 {
        self.minor_units
    }

    pub const fn currency(self) -> Currency {
        self.currency
    }

    pub fn checked_add(self, rhs: Self) -> Result<Self, MoneyError> {
        self.ensure_same_currency(rhs)?;
        let minor_units =
            self.minor_units.checked_add(rhs.minor_units).ok_or(MoneyError::Overflow)?;
        Ok(Self::from_minor_units(minor_units, self.currency))
    }

    pub fn checked_sub(self, rhs: Self) -> Result<Self, MoneyError> {
        self.ensure_same_currency(rhs)?;
        let minor_units =
            self.minor_units.checked_sub(rhs.minor_units).ok_or(MoneyError::Overflow)?;
        Ok(Self::from_minor_units(minor_units, self.currency))
    }

    fn ensure_same_currency(self, rhs: Self) -> Result<(), MoneyError> {
        if self.currency != rhs.currency {
            return Err(MoneyError::CurrencyMismatch);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_naira_without_float_rounding() {
        let amount = Money::parse_major("1200.45", Currency::Ngn).unwrap();
        assert_eq!(amount.minor_units(), 120_045);
    }

    #[test]
    fn pads_single_fractional_digit() {
        let amount = Money::parse_major("12.5", Currency::Ngn).unwrap();
        assert_eq!(amount.minor_units(), 1_250);
    }

    #[test]
    fn parses_the_full_negative_i64_boundary() {
        let amount = Money::parse_major("-92233720368547758.08", Currency::Ngn).unwrap();
        assert_eq!(amount.minor_units(), i64::MIN);
    }

    #[test]
    fn rejects_positive_values_outside_i64_minor_units() {
        assert_eq!(
            Money::parse_major("92233720368547758.08", Currency::Ngn),
            Err(MoneyError::Overflow)
        );
    }

    #[test]
    fn rejects_excess_precision() {
        assert_eq!(Money::parse_major("1.234", Currency::Ngn), Err(MoneyError::ExcessPrecision));
    }

    #[test]
    fn rejects_non_decimal_input() {
        for value in ["", ".", "1.", "1,000", "NaN", "1e3"] {
            assert_eq!(Money::parse_major(value, Currency::Ngn), Err(MoneyError::InvalidDecimal));
        }
    }

    #[test]
    fn arithmetic_is_checked_and_currency_safe() {
        let left = Money::from_minor_units(1_000, Currency::Ngn);
        let right = Money::from_minor_units(250, Currency::Ngn);
        assert_eq!(left.checked_add(right).unwrap().minor_units(), 1_250);
        assert_eq!(left.checked_sub(right).unwrap().minor_units(), 750);
        assert_eq!(
            left.checked_add(Money::from_minor_units(10, Currency::Ngn)),
            Ok(Money::from_minor_units(1_010, Currency::Ngn))
        );
    }

    #[test]
    fn arithmetic_rejects_currency_mismatch_and_overflow() {
        let amount = Money::from_minor_units(i64::MAX, Currency::Ngn);
        assert_eq!(
            amount.checked_add(Money::from_minor_units(1, Currency::Ngn)),
            Err(MoneyError::Overflow)
        );
        assert_eq!(
            Money::from_minor_units(100, Currency::Ngn)
                .checked_add(Money::from_minor_units(100, Currency::Usd)),
            Err(MoneyError::CurrencyMismatch)
        );
    }
}
