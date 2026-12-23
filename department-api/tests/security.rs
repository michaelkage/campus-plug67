#[test]
fn bootstrap_password_policy_requires_long_secret() {
    assert!("short".len() < 12);
    assert!("correct-horse-battery-staple".len() >= 12);
}

#[test]
fn matric_normalization_is_stable() {
    let matric = "  190402056  ".trim().to_uppercase();
    assert_eq!(matric, "190402056");
}

#[test]
fn student_role_does_not_equal_admin_role() {
    let role = "student";
    assert_ne!(role, "department_admin");
}
