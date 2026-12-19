//! Exact sparse multivariate polynomial and rational function arithmetic over `RBig`.
//!
//! Used by the symbolic identity prover (`proof::symbolic`) for exact algebraic expansion,
//! rational common denominators, Pythagorean ring reduction (`sin^2(u) -> 1 - cos^2(u)`),
//! and simple square-root ideal reduction (`sqrt(u)^2 -> u`).

use std::collections::BTreeMap;

use dashu::base::Abs;
use dashu::rational::RBig;

pub(crate) type Monomial = Vec<(String, u32)>;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Poly {
    pub(crate) terms: BTreeMap<Monomial, RBig>,
}

impl Poly {
    pub(crate) fn zero() -> Self {
        Self {
            terms: BTreeMap::new(),
        }
    }

    pub(crate) fn is_zero(&self) -> bool {
        self.terms.is_empty()
    }

    pub(crate) fn from_const(c: RBig) -> Self {
        let mut terms = BTreeMap::new();
        if !c.is_zero() {
            terms.insert(Vec::new(), c);
        }
        Self { terms }
    }

    pub(crate) fn from_var(name: String) -> Self {
        let mut terms = BTreeMap::new();
        terms.insert(vec![(name, 1)], RBig::ONE);
        Self { terms }
    }

    pub(crate) fn add(&self, other: &Self) -> Self {
        let mut terms = self.terms.clone();
        for (m, c) in &other.terms {
            let next = match terms.get(m) {
                Some(prev) => prev + c,
                None => c.clone(),
            };
            if next.is_zero() {
                terms.remove(m);
            } else {
                terms.insert(m.clone(), next);
            }
        }
        Self { terms }
    }

    pub(crate) fn neg(&self) -> Self {
        let terms = self
            .terms
            .iter()
            .map(|(m, c)| (m.clone(), -c.clone()))
            .collect();
        Self { terms }
    }

    pub(crate) fn sub(&self, other: &Self) -> Self {
        self.add(&other.neg())
    }

    pub(crate) fn mul(&self, other: &Self) -> Option<Self> {
        if self.terms.len() * other.terms.len() > 4000 {
            return None;
        }
        let mut terms: BTreeMap<Monomial, RBig> = BTreeMap::new();
        for (m1, c1) in &self.terms {
            for (m2, c2) in &other.terms {
                let mut map: BTreeMap<String, u32> = BTreeMap::new();
                for (v, e) in m1 {
                    *map.entry(v.clone()).or_insert(0) += *e;
                }
                for (v, e) in m2 {
                    *map.entry(v.clone()).or_insert(0) += *e;
                }
                let mono: Monomial = map.into_iter().filter(|(_, e)| *e > 0).collect();
                let prod = c1 * c2;
                let next = match terms.get(&mono) {
                    Some(prev) => prev + &prod,
                    None => prod,
                };
                if next.is_zero() {
                    terms.remove(&mono);
                } else {
                    terms.insert(mono, next);
                }
            }
        }
        Some(Self { terms })
    }

    pub(crate) fn pow(&self, exp: u32) -> Option<Self> {
        if exp > 12 {
            return None;
        }
        let mut acc = Self::from_const(RBig::ONE);
        for _ in 0..exp {
            acc = acc.mul(self)?;
        }
        Some(acc)
    }

    /// Replaces `var^2 -> replacement` repeatedly until every monomial has degree <= 1 in `var`.
    /// Works identically for Pythagorean (`sin^2 -> 1 - cos^2`) and radical (`sqrt(u)^2 -> u`) ideals.
    pub(crate) fn reduce_square_relation(&self, var: &str, replacement: &Self) -> Option<Self> {
        let mut cur = self.clone();
        for _ in 0..24 {
            let mut changed = false;
            let mut next_poly = Self::zero();
            for (mono, coeff) in &cur.terms {
                let var_pow = mono
                    .iter()
                    .find(|(v, _)| v == var)
                    .map(|(_, e)| *e)
                    .unwrap_or(0);
                if var_pow >= 2 {
                    changed = true;
                    let mut rest_mono: Monomial = mono
                        .iter()
                        .filter_map(|(v, e)| {
                            if v == var {
                                let rem = e - 2;
                                if rem > 0 { Some((v.clone(), rem)) } else { None }
                            } else {
                                Some((v.clone(), *e))
                            }
                        })
                        .collect();
                    rest_mono.sort_by(|a, b| a.0.cmp(&b.0));
                    let mut base_terms = BTreeMap::new();
                    base_terms.insert(rest_mono, coeff.clone());
                    let base = Self { terms: base_terms };
                    let replaced = base.mul(replacement)?;
                    next_poly = next_poly.add(&replaced);
                } else {
                    let mut single = BTreeMap::new();
                    single.insert(mono.clone(), coeff.clone());
                    next_poly = next_poly.add(&Self { terms: single });
                }
            }
            cur = next_poly;
            if !changed {
                break;
            }
        }
        Some(cur)
    }

    pub(crate) fn reduce_pythagorean(&self, sin_var: &str, cos_var: &str) -> Option<Self> {
        let one_minus_c2 = Self::from_const(RBig::ONE).sub(
            &Self::from_var(cos_var.to_string()).pow(2)?,
        );
        self.reduce_square_relation(sin_var, &one_minus_c2)
    }

    pub(crate) fn to_latex(&self, pretty_map: &BTreeMap<String, String>) -> String {
        if self.terms.is_empty() {
            return "0".into();
        }
        let mut entries: Vec<(&Monomial, &RBig)> = self.terms.iter().collect();
        entries.sort_by(|(m1, _), (m2, _)| {
            let d1: u32 = m1.iter().map(|(_, e)| *e).sum();
            let d2: u32 = m2.iter().map(|(_, e)| *e).sum();
            d2.cmp(&d1).then_with(|| m1.cmp(m2))
        });

        let mut parts: Vec<String> = Vec::new();
        for (mono, coeff) in entries {
            let neg = coeff < &RBig::ZERO;
            let abs_c = coeff.clone().abs();
            let var_str: String = mono
                .iter()
                .map(|(v, e)| {
                    let disp = pretty_map.get(v).cloned().unwrap_or_else(|| v.clone());
                    if *e == 1 {
                        disp
                    } else if disp.starts_with('\\') && disp.contains('(') {
                        if let Some(pos) = disp.find('(') {
                            format!("{}^{{{}}}{}", &disp[..pos], e, &disp[pos..])
                        } else {
                            format!(r"\left({disp}\right)^{{{e}}}")
                        }
                    } else if disp.starts_with(r"\sqrt") {
                        format!(r"\left({disp}\right)^{{{e}}}")
                    } else {
                        format!("{disp}^{{{e}}}")
                    }
                })
                .collect::<Vec<_>>()
                .join("");

            let coeff_str = if mono.is_empty() {
                fmt_rbig_tex(&abs_c)
            } else if abs_c == RBig::ONE {
                String::new()
            } else {
                fmt_rbig_tex(&abs_c)
            };

            let body = format!("{coeff_str}{var_str}");
            if parts.is_empty() {
                if neg {
                    parts.push(format!("-{body}"));
                } else {
                    parts.push(body);
                }
            } else if neg {
                parts.push(format!("- {body}"));
            } else {
                parts.push(format!("+ {body}"));
            }
        }
        parts.join(" ")
    }
}

pub(crate) fn fmt_rbig_tex(r: &RBig) -> String {
    if r.denominator().is_one() {
        r.numerator().to_string()
    } else if r < &RBig::ZERO {
        format!(
            r"-\frac{{{}}}{{{}}}",
            r.numerator().clone().abs(),
            r.denominator()
        )
    } else {
        format!(r"\frac{{{}}}{{{}}}", r.numerator(), r.denominator())
    }
}

#[derive(Debug, Clone)]
pub(crate) struct RatPoly {
    pub(crate) num: Poly,
    pub(crate) den: Poly,
}

impl RatPoly {
    pub(crate) fn from_poly(p: Poly) -> Self {
        Self {
            num: p,
            den: Poly::from_const(RBig::ONE),
        }
    }

    pub(crate) fn is_poly(&self) -> bool {
        self.den == Poly::from_const(RBig::ONE)
    }

    pub(crate) fn add(&self, other: &Self) -> Option<Self> {
        if self.den == other.den {
            return Some(Self {
                num: self.num.add(&other.num),
                den: self.den.clone(),
            });
        }
        let n1 = self.num.mul(&other.den)?;
        let n2 = other.num.mul(&self.den)?;
        let den = self.den.mul(&other.den)?;
        Some(Self {
            num: n1.add(&n2),
            den,
        })
    }

    pub(crate) fn neg(&self) -> Self {
        Self {
            num: self.num.neg(),
            den: self.den.clone(),
        }
    }

    pub(crate) fn sub(&self, other: &Self) -> Option<Self> {
        self.add(&other.neg())
    }

    pub(crate) fn mul(&self, other: &Self) -> Option<Self> {
        Some(Self {
            num: self.num.mul(&other.num)?,
            den: self.den.mul(&other.den)?,
        })
    }

    pub(crate) fn div(&self, other: &Self) -> Option<Self> {
        if other.num.is_zero() {
            return None;
        }
        Some(Self {
            num: self.num.mul(&other.den)?,
            den: self.den.mul(&other.num)?,
        })
    }

    pub(crate) fn pow(&self, exp: i32) -> Option<Self> {
        if exp == 0 {
            return Some(Self::from_poly(Poly::from_const(RBig::ONE)));
        }
        if exp > 0 {
            let e = exp as u32;
            Some(Self {
                num: self.num.pow(e)?,
                den: self.den.pow(e)?,
            })
        } else {
            let e = (-exp) as u32;
            if self.num.is_zero() {
                return None;
            }
            Some(Self {
                num: self.den.pow(e)?,
                den: self.num.pow(e)?,
            })
        }
    }

    pub(crate) fn to_latex(&self, pretty_map: &BTreeMap<String, String>) -> String {
        let num_s = self.num.to_latex(pretty_map);
        if self.den == Poly::from_const(RBig::ONE) {
            return num_s;
        }
        if self.den == Poly::from_const(-RBig::ONE) {
            return self.num.neg().to_latex(pretty_map);
        }
        let den_s = self.den.to_latex(pretty_map);
        format!(r"\frac{{{num_s}}}{{{den_s}}}")
    }
}
