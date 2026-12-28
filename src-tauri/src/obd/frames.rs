//! Splits an adapter answer into one payload per ECU message.
//!
//! An ELM327 prints the same answer in different ways: with or without a CAN
//! header, with or without spaces, and as numbered segments when a message
//! needs several frames. Every parser works on these payloads, so a header, a
//! frame counter, padding or a missing frame can never be read as vehicle data.

/// Added to an answer when the adapter stopped before its prompt.
pub const TRUNCATED_MARKER: &str = "<TIMEOUT";

const MAX_SINGLE_FRAME_LENGTH: usize = 7;
const LEGACY_HEADER_LENGTH: usize = 3;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EcuMessage {
    /// CAN identifier in upper case, when the adapter printed it.
    pub header: Option<String>,
    /// Message bytes, starting with the response service.
    pub payload: Vec<u8>,
    /// The message was announced as several CAN frames.
    pub multi_frame: bool,
    /// Every announced byte arrived, in order.
    pub complete: bool,
}

struct Line {
    header: Option<String>,
    bytes: Vec<u8>,
    intact: bool,
}

/// Message being rebuilt from numbered frames.
struct Pending {
    /// Line where the message started: answers keep that order.
    line: usize,
    header: Option<String>,
    payload: Vec<u8>,
    total: Option<usize>,
    next_index: u8,
    broken: bool,
}

impl Pending {
    fn is_filled(&self) -> bool {
        self.total.is_some_and(|total| self.payload.len() >= total)
    }

    fn push(&mut self, index: u8, bytes: &[u8], intact: bool) {
        if self.broken || self.is_filled() {
            return;
        }
        if index != self.next_index || !intact {
            self.broken = true;
            return;
        }
        self.payload.extend_from_slice(bytes);
        self.next_index = (self.next_index + 1) & 0x0F;
    }

    fn finish(mut self) -> EcuMessage {
        let complete = !self.broken && self.total.is_none_or(|total| self.payload.len() >= total);
        if let Some(total) = self.total {
            self.payload.truncate(total);
        }
        EcuMessage {
            header: self.header,
            payload: self.payload,
            multi_frame: true,
            complete,
        }
    }
}

fn is_hex(text: &str) -> bool {
    !text.is_empty() && text.bytes().all(|byte| byte.is_ascii_hexdigit())
}

/// Decode hex tokens up to the first unreadable one.
fn decode_hex<'a>(tokens: impl Iterator<Item = &'a str>) -> (Vec<u8>, bool) {
    let mut bytes = Vec::new();
    for token in tokens {
        if !is_hex(token) || !token.len().is_multiple_of(2) {
            return (bytes, false);
        }
        for index in (0..token.len()).step_by(2) {
            match u8::from_str_radix(&token[index..index + 2], 16) {
                Ok(byte) => bytes.push(byte),
                Err(_) => return (bytes, false),
            }
        }
    }
    (bytes, true)
}

fn is_extended_header(text: &str) -> bool {
    text.starts_with("18DA") || text.starts_with("18DB")
}

fn parse_line(line: &str) -> Line {
    let text = line.trim().to_ascii_uppercase();
    let tokens: Vec<&str> = text.split_whitespace().collect();
    let empty = Line {
        header: None,
        bytes: Vec::new(),
        intact: false,
    };
    let Some(&first) = tokens.first() else {
        return empty;
    };
    if !text.is_ascii() || !is_hex(first) {
        return empty;
    }
    let build = |header: Option<String>, (bytes, intact): (Vec<u8>, bool)| Line {
        header,
        bytes,
        intact,
    };

    if tokens.len() == 1 {
        // `7E8064100...` or `18DAF110064100...` printed without spaces.
        let header_length = match first.len() {
            length if !length.is_multiple_of(2) && length > 3 => 3,
            length if length > 8 && is_extended_header(first) => 8,
            _ => 0,
        };
        let (header, data) = first.split_at(header_length);
        return build(
            (header_length > 0).then(|| header.to_string()),
            decode_hex(std::iter::once(data)),
        );
    }
    if matches!(first.len(), 3 | 8) {
        return build(
            Some(first.to_string()),
            decode_hex(tokens[1..].iter().copied()),
        );
    }
    if tokens.len() > 4 && tokens[..4].iter().all(|token| token.len() == 2) {
        let header = tokens[..4].concat();
        if is_extended_header(&header) {
            return build(Some(header), decode_hex(tokens[4..].iter().copied()));
        }
    }
    build(None, decode_hex(tokens.iter().copied()))
}

/// `1: 33 4C 43` (headers off): segment index and its bytes.
fn parse_segment(line: &str) -> Option<(u8, Vec<u8>, bool)> {
    let (index, data) = line.trim().split_once(':')?;
    if index.len() != 1 || !data.is_ascii() {
        return None;
    }
    let index = u8::from_str_radix(index, 16).ok()?;
    let (bytes, intact) = decode_hex(data.split_whitespace());
    Some((index, bytes, intact))
}

/// `00A` alone on a line (headers off): size of the segmented message.
fn parse_announced_length(line: &str) -> Option<usize> {
    let text = line.trim();
    (text.len() == 3 && is_hex(text))
        .then(|| usize::from_str_radix(text, 16).ok())
        .flatten()
        .filter(|length| *length > 0)
}

/// Header, target and source bytes that non-CAN protocols print before the data.
fn has_legacy_header(bytes: &[u8]) -> bool {
    match bytes {
        [0x41 | 0x48, 0x6B, _, ..] => true,
        [format, 0xF1, _, ..] => format & 0x80 != 0,
        _ => false,
    }
}

fn unframed_message(line: Line, marker: &[u8]) -> Option<EcuMessage> {
    let Line {
        header,
        bytes,
        intact,
    } = line;
    let payload = if bytes.starts_with(marker) {
        bytes
    } else if has_legacy_header(&bytes) && bytes[LEGACY_HEADER_LENGTH..].starts_with(marker) {
        // The last byte is the bus checksum.
        bytes[LEGACY_HEADER_LENGTH..bytes.len() - 1].to_vec()
    } else {
        return None;
    };
    Some(EcuMessage {
        header,
        payload,
        multi_frame: false,
        complete: intact,
    })
}

#[derive(Default)]
struct Assembler {
    line: usize,
    messages: Vec<(usize, EcuMessage)>,
    /// Open messages of headered answers, one per ECU.
    open: Vec<Pending>,
    /// Open message of a headers-off answer.
    segmented: Option<Pending>,
}

impl Assembler {
    fn announce(&mut self, total: usize) {
        // Without headers, frames of two ECUs cannot be told apart.
        let overlaps = self
            .segmented
            .as_ref()
            .is_some_and(|pending| !pending.is_filled());
        self.close_segmented(overlaps);
        self.segmented = Some(Pending {
            line: self.line,
            header: None,
            payload: Vec::new(),
            total: Some(total),
            next_index: 0,
            broken: overlaps,
        });
    }

    fn close_segmented(&mut self, broken: bool) {
        if let Some(mut pending) = self.segmented.take() {
            pending.broken |= broken;
            self.messages.push((pending.line, pending.finish()));
        }
    }

    fn add_segment(&mut self, index: u8, bytes: &[u8], intact: bool) {
        let line = self.line;
        self.segmented
            .get_or_insert_with(|| Pending {
                line,
                header: None,
                payload: Vec::new(),
                total: None,
                next_index: 0,
                broken: false,
            })
            .push(index, bytes, intact);
    }

    /// Returns false when the line does not carry a CAN frame type.
    fn add_can_frame(&mut self, header: &str, bytes: &[u8], intact: bool) -> bool {
        let Some(&control) = bytes.first() else {
            return true;
        };
        let low = control & 0x0F;
        match control >> 4 {
            0 if (1..=MAX_SINGLE_FRAME_LENGTH).contains(&usize::from(low)) => {
                let length = usize::from(low);
                let end = bytes.len().min(length + 1);
                let message = EcuMessage {
                    header: Some(header.to_string()),
                    payload: bytes[1..end].to_vec(),
                    multi_frame: false,
                    complete: end == length + 1,
                };
                self.messages.push((self.line, message));
            }
            1 if bytes.len() > 2 => {
                self.close_open(header);
                self.open.push(Pending {
                    line: self.line,
                    header: Some(header.to_string()),
                    payload: bytes[2..].to_vec(),
                    total: Some((usize::from(low) << 8) | usize::from(bytes[1])),
                    next_index: 1,
                    broken: !intact,
                });
            }
            2 => {
                let open = self
                    .open
                    .iter_mut()
                    .find(|pending| pending.header.as_deref() == Some(header));
                if let Some(pending) = open {
                    pending.push(low, &bytes[1..], intact);
                }
            }
            0 | 1 | 3 => {}
            _ => return false,
        }
        true
    }

    fn close_open(&mut self, header: &str) {
        if let Some(position) = self
            .open
            .iter()
            .position(|pending| pending.header.as_deref() == Some(header))
        {
            let pending = self.open.remove(position);
            self.messages.push((pending.line, pending.finish()));
        }
    }

    fn finish(mut self) -> Vec<EcuMessage> {
        self.close_segmented(false);
        let open = std::mem::take(&mut self.open);
        self.messages.extend(
            open.into_iter()
                .map(|pending| (pending.line, pending.finish())),
        );
        self.messages.sort_by_key(|(line, _)| *line);
        self.messages
            .into_iter()
            .map(|(_, message)| message)
            .collect()
    }
}

/// Messages of an answer whose payload starts with `marker` (service, then PID).
pub fn assemble(response: &str, marker: &[u8]) -> Vec<EcuMessage> {
    let mut assembler = Assembler::default();
    for (number, text) in response.lines().enumerate() {
        assembler.line = number;
        if let Some(total) = parse_announced_length(text) {
            assembler.announce(total);
            continue;
        }
        if let Some((index, bytes, intact)) = parse_segment(text) {
            assembler.add_segment(index, &bytes, intact);
            continue;
        }
        let line = parse_line(text);
        if let Some(header) = line.header.as_deref() {
            if assembler.add_can_frame(header, &line.bytes, line.intact) {
                continue;
            }
        }
        if let Some(message) = unframed_message(line, marker) {
            assembler.messages.push((number, message));
        }
    }
    let mut messages = assembler.finish();
    messages.retain(|message| message.payload.starts_with(marker));
    messages
}

/// The adapter stopped before the end of its answer.
pub fn is_truncated(response: &str) -> bool {
    response.contains(TRUNCATED_MARKER)
}

/// Refusal code of the first `7F <service> <code>` message.
pub fn negative_response_code(response: &str, service: u8) -> Option<u8> {
    negative_response_codes(response, service).first().copied()
}

/// Refusal codes sent for `service`, one per ECU message.
pub fn negative_response_codes(response: &str, service: u8) -> Vec<u8> {
    assemble(response, &[0x7F, service])
        .iter()
        .filter_map(|message| message.payload.get(2).copied())
        .collect()
}

#[cfg(test)]
#[path = "frames_tests.rs"]
mod tests;
