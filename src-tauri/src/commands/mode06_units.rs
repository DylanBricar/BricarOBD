//! Units and scaling of the CAN test results (SAE J1979 unit identifiers).
//! Values cross-checked with the table published by the python-OBD project.

#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct Scaling {
    pub unit: &'static str,
    factor: f64,
    offset: f64,
    signed: bool,
}

impl Scaling {
    pub fn apply(&self, raw: u16) -> f64 {
        let value = if self.signed {
            f64::from(raw as i16)
        } else {
            f64::from(raw)
        };
        value * self.factor + self.offset
    }
}

/// First unit identifier that uses signed values
const FIRST_SIGNED_ID: u8 = 0x80;
const TEMPERATURE_ID: u8 = 0x16;
const SIGNED_TRIM_ID: u8 = 0x39;

/// Unknown units keep the raw number, without a unit
pub(crate) fn scaling(id: u8) -> Scaling {
    let (factor, unit) = factor_and_unit(id);
    Scaling {
        unit,
        factor,
        offset: match id {
            TEMPERATURE_ID => -40.0,
            SIGNED_TRIM_ID => -327.68,
            _ => 0.0,
        },
        signed: id >= FIRST_SIGNED_ID,
    }
}

fn factor_and_unit(id: u8) -> (f64, &'static str) {
    match id {
        0x02 | 0x82 => (0.1, ""),
        0x03 | 0x83 => (0.01, ""),
        0x04 | 0x84 => (0.001, ""),
        0x05 | 0x85 => (0.000_030_5, ""),
        0x06 | 0x86 => (0.000_305, ""),
        0x07 => (0.25, "RPM"),
        0x08 => (0.01, "km/h"),
        0x09 => (1.0, "km/h"),
        0x0A | 0x8A => (0.122, "mV"),
        0x0B | 0x8B => (0.001, "V"),
        0x0C | 0x8C => (0.01, "V"),
        0x0D | 0x8D => (0.003_906_25, "mA"),
        0x0E | 0x8E => (0.001, "A"),
        0x0F => (0.01, "A"),
        0x10 | 0x90 => (1.0, "ms"),
        0x11 => (100.0, "ms"),
        0x12 => (1.0, "s"),
        0x13 => (1.0, "mΩ"),
        0x14 => (1.0, "Ω"),
        0x15 => (1.0, "kΩ"),
        TEMPERATURE_ID | 0x96 => (0.1, "°C"),
        0x17 | 0xFC => (0.01, "kPa"),
        0x18 => (0.011_7, "kPa"),
        0x19 => (0.079, "kPa"),
        0x1A => (1.0, "kPa"),
        0x1B => (10.0, "kPa"),
        0x1C | 0x9C => (0.01, "°"),
        0x1D | 0x9D => (0.5, "°"),
        0x1E => (0.000_030_5, "λ"),
        0x1F => (0.05, "A/F"),
        0x20 => (0.003_906_25, ""),
        0x21 => (1.0, "mHz"),
        0x22 => (1.0, "Hz"),
        0x23 => (1.0, "kHz"),
        0x25 => (1.0, "km"),
        0x26 => (0.1, "mV/ms"),
        0x27 => (0.01, "g/s"),
        0x28 | 0xA8 => (1.0, "g/s"),
        0x29 | 0xA9 => (0.25, "Pa/s"),
        0x2A => (0.001, "kg/h"),
        0x2C | 0x36 => (0.01, "g"),
        0x2D | 0xAD => (0.01, "mg"),
        0x2F | SIGNED_TRIM_ID | 0xAF => (0.01, "%"),
        0x30 => (0.001_526, "%"),
        0x31 => (0.001, "L"),
        0x32 => (0.000_030_5, "in"),
        0x33 => (0.000_244_14, "λ"),
        0x34 => (1.0, "min"),
        0x35 => (10.0, "ms"),
        0x37 => (0.1, "g"),
        0x38 => (1.0, "g"),
        0x3A => (0.001, "g"),
        0x3B => (0.000_1, "g"),
        0x3C => (0.1, "µs"),
        0x3D => (0.01, "mA"),
        0x3F => (0.01, "L"),
        0x40 | 0x87 => (1.0, "ppm"),
        0x41 => (0.01, "µA"),
        0x99 => (0.1, "kPa"),
        0xAE => (0.1, "mg"),
        0xB0 => (0.003_052, "%"),
        0xB1 => (2.0, "mV/s"),
        0xFD => (0.001, "kPa"),
        0xFE => (0.25, "Pa"),
        _ => (1.0, ""),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scales_offsets_and_signs() {
        assert!((scaling(0x16).apply(900) - 50.0).abs() < 1e-9);
        assert_eq!(scaling(0x16).unit, "°C");
        assert!((scaling(0x0B).apply(1450) - 1.45).abs() < 1e-9);
        assert_eq!(scaling(0x90).apply(0xFFFF), -1.0);
        assert_eq!(scaling(0x10).apply(0xFFFF), 65535.0);
        assert!((scaling(0x39).apply(0x8000)).abs() < 1e-9);
    }

    #[test]
    fn unknown_unit_keeps_the_raw_number() {
        let unknown = scaling(0x7F);
        assert_eq!((unknown.apply(300), unknown.unit), (300.0, ""));
    }
}
