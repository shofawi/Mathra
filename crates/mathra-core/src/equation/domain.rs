use std::collections::BTreeMap;

use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr};

/// Explicit algebraic domain constraint extracted from an expression AST
/// (for extraneous-root filtering in logarithmic, rational, and radical equations).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum DomainConstraint {
    /// Logarithm numerus must be strictly positive: `expr > 0`.
    NumerusPositive { expr: Expr },
    /// Logarithm base must be strictly positive and not equal to 1: `expr > 0, expr != 1`.
    LogBaseValid { expr: Expr },
    /// Fraction denominator must be non-zero: `expr != 0`.
    DenominatorNonZero { expr: Expr },
    /// Even-root radicand must be non-negative: `expr >= 0`.
    RadicandNonNegative { expr: Expr },
}

impl DomainConstraint {
    /// Returns a KaTeX-strict LaTeX representation of this domain condition.
    #[must_use]
    pub fn condition_latex(&self) -> String {
        match self {
            Self::NumerusPositive { expr } => format!("{} > 0", expr.to_latex()),
            Self::LogBaseValid { expr } => {
                let t = expr.to_latex();
                format!(r"{t} > 0,\; {t} \neq 1")
            }
            Self::DenominatorNonZero { expr } => format!(r"{} \neq 0", expr.to_latex()),
            Self::RadicandNonNegative { expr } => format!(r"{} \ge 0", expr.to_latex()),
        }
    }

    /// Evaluates whether `candidate` for `var` satisfies this domain constraint.
    /// Returns `Ok(())` when valid, or `Err(reason)` with a KaTeX-strict inline-math explanation.
    pub fn check_value(
        &self,
        var: &str,
        candidate: &ExactValue,
        env: &BTreeMap<String, ExactValue>,
    ) -> Result<(), String> {
        let mut local = env.clone();
        local.insert(var.to_string(), candidate.clone());

        let expr = match self {
            Self::NumerusPositive { expr }
            | Self::LogBaseValid { expr }
            | Self::DenominatorNonZero { expr }
            | Self::RadicandNonNegative { expr } => expr,
        };

        let eval_res = expr.eval(&local);
        let Ok(val) = eval_res else {
            return Err(format!(
                "Ditolak karena syarat domain ${}$ tidak terdefinisi pada ${var} = {}$",
                self.condition_latex(),
                candidate.to_latex()
            ));
        };
        let val_f = val.to_f64();
        let val_tex = val.to_latex();

        match self {
            Self::NumerusPositive { expr } => {
                let ok = if val.is_exact() {
                    !val.is_zero() && !val.is_negative()
                } else {
                    val_f.is_finite() && val_f > 1e-12
                };
                if ok {
                    Ok(())
                } else {
                    Err(format!(
                        "Ditolak karena syarat numerus ${} > 0$ tidak terpenuhi (bernilai ${val_tex}$)",
                        expr.to_latex()
                    ))
                }
            }
            Self::LogBaseValid { expr } => {
                let ok = if val.is_exact() {
                    !val.is_zero() && !val.is_negative() && val != ExactValue::one()
                } else {
                    val_f.is_finite() && val_f > 1e-12 && (val_f - 1.0).abs() > 1e-12
                };
                if ok {
                    Ok(())
                } else {
                    let t = expr.to_latex();
                    Err(format!(
                        "Ditolak karena syarat basis logaritma ${t} > 0$ dan ${t} \\neq 1$ tidak terpenuhi (bernilai ${val_tex}$)"
                    ))
                }
            }
            Self::DenominatorNonZero { expr } => {
                let ok = if val.is_exact() {
                    !val.is_zero()
                } else {
                    val_f.is_finite() && val_f.abs() > 1e-12
                };
                if ok {
                    Ok(())
                } else {
                    Err(format!(
                        "Ditolak karena penyebut ${}$ bernilai $0$",
                        expr.to_latex()
                    ))
                }
            }
            Self::RadicandNonNegative { expr } => {
                let ok = if val.is_exact() {
                    !val.is_negative()
                } else {
                    val_f.is_finite() && val_f >= -1e-12
                };
                if ok {
                    Ok(())
                } else {
                    Err(format!(
                        "Ditolak karena isi akar ${} \\ge 0$ tidak terpenuhi (bernilai ${val_tex}$)",
                        expr.to_latex()
                    ))
                }
            }
        }
    }
}

/// Candidate root rejected as extraneous by a domain or equation plug-back check.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RejectedRoot {
    pub value: ExactValue,
    pub constraint: Option<DomainConstraint>,
    /// Natural-language explanation with inline `$...$` LaTeX (ready for `sub_steps`).
    pub reason: String,
    /// Pure KaTeX-strict LaTeX summary of the violated condition.
    pub condition_latex: String,
}

/// Partition of candidate roots into domain-valid roots and rejected extraneous roots.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DomainCheckResult {
    pub valid: Vec<ExactValue>,
    pub rejected: Vec<RejectedRoot>,
}

/// Walks `expr` and collects all explicit algebraic domain constraints that depend on `var`.
#[must_use]
pub fn collect_domain_constraints(expr: &Expr, var: &str) -> Vec<DomainConstraint> {
    fn push_unique(out: &mut Vec<DomainConstraint>, c: DomainConstraint) {
        if !out.contains(&c) {
            out.push(c);
        }
    }

    fn walk(expr: &Expr, var: &str, out: &mut Vec<DomainConstraint>) {
        match expr {
            Expr::Literal(_) | Expr::Var(_) => {}
            Expr::Unary { expr: inner, .. } => walk(inner, var, out),
            Expr::Binary { op, left, right } => {
                walk(left, var, out);
                walk(right, var, out);
                match op {
                    BinaryOp::Div => {
                        if right.referenced_vars().contains(var) {
                            push_unique(
                                out,
                                DomainConstraint::DenominatorNonZero {
                                    expr: (**right).clone(),
                                },
                            );
                        }
                    }
                    BinaryOp::Pow => {
                        if left.referenced_vars().contains(var)
                            && let Ok(ExactValue::Rational(exp_r)) = right.eval(&BTreeMap::new())
                        {
                            if exp_r < RBig::ZERO {
                                push_unique(
                                    out,
                                    DomainConstraint::DenominatorNonZero {
                                        expr: (**left).clone(),
                                    },
                                );
                            }
                            if let Ok(den) = u64::try_from(exp_r.denominator().clone())
                                && den > 1
                                && den.is_multiple_of(2)
                            {
                                push_unique(
                                    out,
                                    DomainConstraint::RadicandNonNegative {
                                        expr: (**left).clone(),
                                    },
                                );
                            }
                        }
                    }
                    BinaryOp::Add | BinaryOp::Sub | BinaryOp::Mul => {}
                }
            }
            Expr::Call { name, args } => {
                for arg in args {
                    walk(arg, var, out);
                }
                match (name.as_str(), args.as_slice()) {
                    ("ln" | "log" | "log10", [arg]) if arg.referenced_vars().contains(var) => {
                        push_unique(
                            out,
                            DomainConstraint::NumerusPositive { expr: arg.clone() },
                        );
                    }
                    ("log_base", [base, arg]) => {
                        if base.referenced_vars().contains(var) {
                            push_unique(
                                out,
                                DomainConstraint::LogBaseValid { expr: base.clone() },
                            );
                        }
                        if arg.referenced_vars().contains(var) {
                            push_unique(
                                out,
                                DomainConstraint::NumerusPositive { expr: arg.clone() },
                            );
                        }
                    }
                    ("sqrt", [arg]) if arg.referenced_vars().contains(var) => {
                        push_unique(
                            out,
                            DomainConstraint::RadicandNonNegative { expr: arg.clone() },
                        );
                    }
                    _ => {}
                }
            }
            Expr::Matrix(rows) => {
                for row in rows {
                    for cell in row {
                        walk(cell, var, out);
                    }
                }
            }
            Expr::Series {
                start, end, body, ..
            } => {
                walk(start, var, out);
                walk(end, var, out);
                walk(body, var, out);
            }
        }
    }

    let mut out = Vec::new();
    walk(expr, var, &mut out);
    out
}

/// Filters `candidates` against explicit `constraints`, partitioning into valid vs rejected roots.
#[must_use]
pub fn filter_roots_by_domain(
    candidates: &[ExactValue],
    constraints: &[DomainConstraint],
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> DomainCheckResult {
    let mut valid = Vec::new();
    let mut rejected = Vec::new();
    for cand in candidates {
        let mut failed: Option<RejectedRoot> = None;
        for c in constraints {
            if let Err(reason) = c.check_value(var, cand, env) {
                failed = Some(RejectedRoot {
                    value: cand.clone(),
                    constraint: Some(c.clone()),
                    reason,
                    condition_latex: c.condition_latex(),
                });
                break;
            }
        }
        if let Some(rej) = failed {
            rejected.push(rej);
        } else {
            valid.push(cand.clone());
        }
    }
    DomainCheckResult { valid, rejected }
}

/// Filters `candidates` against both explicit `constraints` and exact/numeric equation plug-back
/// (`lhs(r) == rhs(r)`), catching extraneous roots introduced by squaring (e.g. `\sqrt{2x+3} = x`).
#[must_use]
pub fn filter_roots_with_equation_check(
    candidates: &[ExactValue],
    lhs: &Expr,
    rhs: &Expr,
    constraints: &[DomainConstraint],
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> DomainCheckResult {
    let mut res = filter_roots_by_domain(candidates, constraints, var, env);
    let mut verified = Vec::with_capacity(res.valid.len());
    for cand in res.valid {
        let mut local = env.clone();
        local.insert(var.to_string(), cand.clone());
        match (lhs.eval(&local), rhs.eval(&local)) {
            (Ok(lv), Ok(rv)) => {
                let matches = if lv.is_exact() && rv.is_exact() {
                    lv == rv
                } else {
                    let lf = lv.to_f64();
                    let rf = rv.to_f64();
                    lf.is_finite() && rf.is_finite() && (lf - rf).abs() < 1e-9
                };
                if matches {
                    verified.push(cand);
                } else {
                    let lt = lv.to_latex();
                    let rt = rv.to_latex();
                    res.rejected.push(RejectedRoot {
                        value: cand,
                        constraint: None,
                        reason: format!(
                            "Ditolak saat uji balik ke persamaan asal (${lt} \\neq {rt}$)"
                        ),
                        condition_latex: format!(r"{lt} \neq {rt}"),
                    });
                }
            }
            _ => {
                let ct = cand.to_latex();
                res.rejected.push(RejectedRoot {
                    value: cand,
                    constraint: None,
                    reason: format!(
                        "Ditolak karena persamaan asal tidak terdefinisi pada ${var} = {ct}$"
                    ),
                    condition_latex: format!("{var} = {ct}"),
                });
            }
        }
    }
    DomainCheckResult {
        valid: verified,
        rejected: res.rejected,
    }
}
