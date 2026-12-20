pub mod board;
pub mod calculus;
pub mod conditional;
pub mod conic;
pub mod elementary;
pub mod ellipsis_series;
pub mod equation;
pub mod error;
pub mod exact;
pub mod expr;
pub mod generator;
pub mod geometry;
pub mod human_methods;
pub mod inequality;
pub mod junior_high;
pub mod linalg;
pub mod methods;
pub mod number_theory;
pub mod ode_num;
pub mod piecewise;
pub mod plotter;
pub mod proglin;
pub mod proof;
pub mod radix;
pub mod senior_high;
pub mod shortcuts;
pub mod stats;
pub mod steps;
pub mod system;
pub mod units;

pub use board::{BoardHistory, BoardState, MathBlock, SCHEMA_VERSION};
pub use calculus::{
    CalculusQuery, CalculusResult, DerivativeSample, IntegralVisualTrace, NewtonIterPoint,
    OdeStepPoint, RiemannBar, RiemannLevel, SlopeTick, StationaryMarker, antiderivative_expr,
    calculus_str_to_latex, compute_gradient_components, differentiate_expr, eval_calculus_str,
    eval_gradient, eval_partial_derivative, generate_definite_integral_steps,
    generate_derivative_steps, generate_gradient_steps, generate_indefinite_integral_steps,
    generate_limit_steps, generate_partial_derivative_steps, generate_stationary_points_steps,
    integrate_gauss_kronrod_f64, is_calculus_str, ordered_gradient_vars, parse_calculus_query,
    simplify_expr,
};
pub use conic::{
    ConicAnalysis, ConicKind, analyze_conic_str, is_conic_candidate_str, is_conic_equation_str,
};
pub use conditional::{
    ConditionalEvalResult, ParsedConditional, available_conditional_methods,
    conditional_expr_to_latex, eval_conditional_str, eval_conditional_with_method,
    is_conditional_str, parse_conditional,
};
pub use ellipsis_series::{
    EllipsisSeriesEval, ellipsis_series_to_latex, eval_ellipsis_series_str, is_ellipsis_series_str,
};
pub use elementary::{
    ClockAngleVisualTrace, LatticeCell, LatticeMulVisualTrace, PieChartVisualTrace, PieSliceItem,
    RatioScaleVisualTrace, eval_clock_angle_str, eval_lattice_call_str, eval_pie_chart_str,
    eval_ratio_scale_str, generate_lattice_mul_trace, is_clock_angle_expr_str,
    is_elementary_direct_expr_str, is_lattice_call_expr_str, is_pie_chart_expr_str,
    is_ratio_scale_expr_str,
};
pub use equation::{
    DomainCheckResult, DomainConstraint, EquationOutcome, RejectedRoot, collect_domain_constraints,
    filter_roots_by_domain, filter_roots_with_equation_check, is_equation_str, solve_equation_str,
};
pub use inequality::{
    IneqOp, InequalitySolution, InequalityVisualTrace, NumberLinePoint, NumberLineRegion,
    inequality_str_to_latex, is_inequality_str, solve_inequality_str,
};
pub use error::MathError;
pub use exact::ExactValue;
pub use generator::{
    evaluate_generated_answer, generate_from_blueprint, generate_question, list_generator_topics,
    types::{
        AnswerEvaluation, AnswerStatus, CanonicalAnswer, Difficulty, Distractor, DistractorSource,
        GeneratedQuestion, GeneratorError, GeneratorTopicInfo, OptionItem, ProblemBlueprint,
        QuestionMode, QuestionSource, SymbolicFingerprint,
    },
};
pub use expr::{
    AngleUnit, BinaryOp, CardTransform, Expr, SubtermInfo, UnaryOp, apply_transform_at_path,
    apply_transform_str, current_angle_unit, eval_str, expr_str_to_interactive_latex,
    expr_str_to_latex, extract_integer_binary_pair, has_unfilled_placeholder, list_editable_atoms,
    list_subterms, merge_expr_strs, normalize_placeholders_for_katex, parse_expr,
    replace_node_at_path, sanitize_latex_decorations, split_expr_str, with_angle_unit,
};
pub use methods::{
    AlgebraVisualTrace, BalanceAction, CramerVarFrame, EuclidRung, FactorTreeSplit, KabatakuFrame,
    MatrixVisualTrace, MethodInfo, MethodStepsOutput, ObeFrame, available_methods,
    generate_steps_by_method,
};
pub use number_theory::{
    exact_factorial, exact_ncr, exact_npr, extended_gcd_i128, is_prime_u64, mod_inverse_i128,
    prime_factorize_u64,
};
pub use ode_num::{
    OdeQuery, OdeResult, TTestResult, is_ode_str, ode_str_to_latex, one_sample_t_test,
    parse_ode_query, solve_ode_rk4,
};
pub use geometry::{LineEquation, Point2D, SegmentAnalysis, Slope, Vec2D, analyze_segment};
pub use human_methods::{
    AbsVisualTrace, HornerVisualTrace, HumanMethodEval, HumanVisualTrace, PascalTermItem,
    PascalVisualTrace, SequenceVisualTrace, TruthTableVisualTrace, eval_abs_relation_str,
    eval_horner_str, eval_human_direct_expr_str, eval_pascal_binomial_str, eval_sequence_gauss_str,
    eval_truth_table_str, is_abs_relation_str, is_explicit_horner_str, is_horner_query,
    is_human_direct_expr_str, is_pascal_binomial_query, is_sequence_query_str, is_truth_table_str,
};
pub use junior_high::{
    CircleSimilarityVisualTrace, GeoTransformVisualTrace, VennVisualTrace,
    eval_circle_similarity_str, eval_geo_transform_str, eval_venn_str,
    is_circle_similarity_expr_str, is_geo_transform_expr_str, is_junior_high_direct_expr_str,
    is_venn_expr_str,
};
pub use piecewise::{
    DomainInterval, MAX_PIECEWISE_BRANCHES, ParsedPiecewise, ParsedPiecewiseBranch,
    PiecewiseBoundaryMarker, PiecewiseBranchDto, PiecewiseContinuityItem, PiecewiseContinuityKind,
    PiecewiseEvalResult, PiecewiseVisualTrace, eval_piecewise_str, is_piecewise_str,
    parse_domain_condition, parse_piecewise_str, piecewise_expr_to_latex,
    split_domain_restricted_graph_expr,
};
pub use plotter::{
    BatchedCurvesF32, GraphExprKind, GridTicks, ImplicitGraphSample, ImplicitSamplingConfig,
    InequalityOp, ParsedGraphExpr, SamplingConfig, Viewport, classify_graph_expr,
    compute_grid_ticks, extract_graph_parameters, find_intersections, find_roots,
    heckbert_nice_num, parse_graph_expr_2d, sample_curve_f64, sample_curves_batch_f32,
    sample_domain_restricted_curve_f64, sample_implicit_graph,
};
pub use radix::{
    RadixBitRow, RadixBitWeight, RadixDivRow, RadixEvalResult, RadixNibble, RadixVisualTrace,
    eval_radix_expr_str, is_radix_expr_str,
};
pub use proglin::{
    LinearProgVisualTrace, LpCornerPoint, LpLineSpec, eval_linear_prog_selidik_str,
    eval_linear_prog_str,
};
pub use proof::{
    ProofEvalResult, ProofStatus, eval_proof_str, is_proof_str, parse_proof_str,
    proof_expr_to_latex,
};
pub use senior_high::{
    BinomialBarItem, ComplexArgandVisualTrace, FuncCompInvVisualTrace, ProbBayesBinomVisualTrace,
    eval_complex_str, eval_func_comp_inv_str, eval_prob_bayes_binom_str, is_complex_expr_str,
    is_func_comp_inv_expr_str, is_linear_prog_expr_str, is_prob_bayes_binom_expr_str,
    is_senior_high_direct_expr_str,
};
pub use shortcuts::{available_shortcut_methods, generate_shortcut_steps, is_shortcut_method_id};
pub use stats::{
    HistogramBin, NormalProbResult, QuartileMethod, RegressionResult, StatsSummary, WelfordStats,
    build_histogram, compute_normal_probability, linear_regression, polynomial_regression,
    summarize, summarize_with_method, welford_stats,
};
pub use steps::{
    ColumnMulTrace, LinearEquationTrace, LinearSolution, LinearStep, LinearStepKind,
    PartialProduct, PorogapitStep, PorogapitTrace, generate_column_multiplication,
    generate_porogapit, solve_linear_equation, solve_linear_equation_with_raw,
};
pub use system::{SystemSolution, is_system_str, solve_system_str, split_system_equations};
pub use units::{
    DimVec, UNIT_SPECS, UnitEvalOutcome, UnitSpec, attach_unit_to_expr, eval_unit_expr_str,
    eval_unit_expr_with_target, is_unit_expr_str, lookup_unit,
};
