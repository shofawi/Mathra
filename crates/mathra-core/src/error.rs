use thiserror::Error;

/// Unified error type for `mathra-core`.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum MathError {
    #[error("division by zero")]
    DivisionByZero,

    #[error("square root of negative number is not real")]
    NegativeSqrt,

    #[error("non-integer exponent on negative base is not real")]
    InvalidPower,

    #[error("exponent magnitude too large for exact evaluation: {0}")]
    ExponentTooLarge(i64),

    #[error("invalid number literal: {0}")]
    InvalidNumber(String),

    #[error("parse error at position {position}: {message}")]
    ParseError { position: usize, message: String },

    #[error("undefined variable: {0}")]
    UndefinedVariable(String),

    #[error("unknown function: {0}")]
    UnknownFunction(String),

    #[error("invalid argument count for `{name}`: expected {expected}, got {got}")]
    InvalidArity {
        name: String,
        expected: usize,
        got: usize,
    },

    #[error("cyclic dependency detected involving block `{0}`")]
    CyclicDependency(String),

    #[error("duplicate variable label `{0}` across multiple blocks")]
    DuplicateVariable(String),

    #[error("unsupported schema version: {0}")]
    UnsupportedSchemaVersion(u32),

    #[error("serialization error: {0}")]
    Serialization(String),

    #[error("{0}")]
    InvalidStepInput(String),

    #[error("Lengkapi kotak kosong (□) pada rumus atau matriks terlebih dahulu")]
    IncompleteExpression,

    #[error("resource limit exceeded: {0}")]
    ResourceLimitExceeded(String),
}
