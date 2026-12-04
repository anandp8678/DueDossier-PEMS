import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ApiError, extractFieldErrors, formatApiErrorMessage } from "@/api/client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, SelectInput, TextInput } from "@/components/ui/input";
import { useSignup } from "./useAuth";

export function SignupPage() {
  const navigate = useNavigate();
  const signup = useSignup();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [enterpriseType, setEnterpriseType] = useState<"micro" | "small">("micro");
  const [gstin, setGstin] = useState("");
  const [udyamNumber, setUdyamNumber] = useState("");
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!email.trim()) errs.email = "Email is required";
    if (password.length < 10) errs.password = "Password must be at least 10 characters";
    if (password !== confirmPassword) errs.confirmPassword = "Passwords do not match";
    if (!businessName.trim()) errs.business_name = "Business name is required";

    setLocalErrors(errs);
    if (Object.keys(errs).length > 0) return;

    try {
      await signup.mutateAsync({
        email: email.trim(),
        password,
        business_name: businessName.trim(),
        enterprise_type: enterpriseType,
        gstin: gstin.trim(),
        udyam_number: udyamNumber.trim(),
      });
      navigate("/home", { replace: true });
    } catch {
      // Handled by mutation state
    }
  }

  const serverFieldErrors = extractFieldErrors(signup.error);
  const fieldErrors = { ...serverFieldErrors, ...localErrors };
  const generalError =
    signup.error instanceof ApiError && Object.keys(serverFieldErrors).length === 0
      ? formatApiErrorMessage(signup.error)
      : signup.isError && Object.keys(fieldErrors).length === 0
        ? "Could not complete sign up. Please check your details."
        : null;

  return (
    <section className="dd-canvas-frosted mx-auto max-w-lg rounded-3xl p-6 shadow-2xl sm:p-8">
      <div className="mb-5 space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand">
          New Workspace
        </p>
        <h2 className="text-xl font-bold tracking-tight text-ink">Create your business account</h2>
        <p className="text-sm text-muted">
          Sets up your owner login and private business workspace together.
        </p>
      </div>

      {generalError && (
        <Alert variant="error" className="mb-4">
          {generalError}
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div className="space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
            Owner Credentials
          </h3>

          <Field id="signup-email" label="Email address" error={fieldErrors.email} required>
            <TextInput
              id="signup-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              hasError={Boolean(fieldErrors.email)}
              placeholder="owner@company.in"
              required
            />
          </Field>

          <Field
            id="signup-password"
            label="Password"
            hint="At least 10 characters; avoid common or all-numeric passwords."
            error={fieldErrors.password}
            required
          >
            <TextInput
              id="signup-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              hasError={Boolean(fieldErrors.password)}
              required
            />
          </Field>

          <Field
            id="signup-confirm-password"
            label="Confirm password"
            error={fieldErrors.confirmPassword}
            required
          >
            <TextInput
              id="signup-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              hasError={Boolean(fieldErrors.confirmPassword)}
              required
            />
          </Field>
        </div>

        <div className="space-y-4 border-t border-slate-200/70 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
            Business Details
          </h3>

          <Field
            id="signup-business-name"
            label="Business name"
            error={fieldErrors.business_name}
            required
          >
            <TextInput
              id="signup-business-name"
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              hasError={Boolean(fieldErrors.business_name)}
              placeholder="Kaveri Precision Components"
              required
            />
          </Field>

          <Field
            id="signup-enterprise-type"
            label="Enterprise type"
            error={fieldErrors.enterprise_type}
            required
          >
            <SelectInput
              id="signup-enterprise-type"
              value={enterpriseType}
              onChange={(e) => setEnterpriseType(e.target.value as "micro" | "small")}
              hasError={Boolean(fieldErrors.enterprise_type)}
            >
              <option value="micro">Micro</option>
              <option value="small">Small</option>
            </SelectInput>
          </Field>

          <Field
            id="signup-gstin"
            label="GST number (GSTIN)"
            hint="Optional for unregistered micro businesses (15 characters, e.g. 27AAPFU0939F1ZV)."
            error={fieldErrors.gstin}
          >
            <TextInput
              id="signup-gstin"
              type="text"
              value={gstin}
              onChange={(e) => setGstin(e.target.value.toUpperCase())}
              hasError={Boolean(fieldErrors.gstin)}
              placeholder="27AAPFU0939F1ZV"
              maxLength={15}
            />
          </Field>

          <Field
            id="signup-udyam"
            label="Udyam registration number"
            hint="Optional (format: UDYAM-XX-00-0000000)."
            error={fieldErrors.udyam_number}
          >
            <TextInput
              id="signup-udyam"
              type="text"
              value={udyamNumber}
              onChange={(e) => setUdyamNumber(e.target.value.toUpperCase())}
              hasError={Boolean(fieldErrors.udyam_number)}
              placeholder="UDYAM-MH-01-0000123"
              maxLength={19}
            />
          </Field>
        </div>

        <Button type="submit" className="w-full" disabled={signup.isPending}>
          {signup.isPending ? "Creating account…" : "Create account & business"}
        </Button>
      </form>

      <p className="mt-5 border-t border-slate-200/70 pt-4 text-center text-sm text-muted">
        Already registered?{" "}
        <Link to="/login" className="font-medium text-brand hover:underline">
          Log in
        </Link>
      </p>
    </section>
  );
}
