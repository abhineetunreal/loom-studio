"use client";

type StepDef = {
  number: number;
  label: string;
};

const STEPS: StepDef[] = [
  { number: 1, label: "Choose a design" },
  { number: 2, label: "Customise" },
  { number: 3, label: "Pick a size" },
  { number: 4, label: "Save and checkout" },
];

type Props = {
  /** 1-based index of the current active step */
  currentStep?: number;
};

export default function ProgressStepper({ currentStep = 1 }: Props) {
  return (
    <div className="bg-cb-page border-b border-cb-border-default rounded-lg flex items-center px-8 lg:px-[120px] py-3 gap-4 w-full">
      {STEPS.map((step, i) => {
        const isDone = step.number < currentStep;
        const isActive = step.number === currentStep;
        const isUpcoming = step.number > currentStep;

        return (
          <div key={step.number} className="contents">
            {/* Step pill */}
            <div className="flex items-center gap-2.5 shrink-0">
              {/* Number circle */}
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                  isDone
                    ? "bg-cb-action"
                    : isActive
                    ? "bg-cb-action"
                    : "border border-cb-border-default"
                }`}
              >
                {isDone ? (
                  <img
                    src="/icons/check-stepper.svg"
                    alt=""
                    className="w-4 h-4"
                  />
                ) : (
                  <span
                    className={`text-[13px] font-semibold leading-[18px] ${
                      isActive ? "text-white" : "text-cb-secondary"
                    }`}
                  >
                    {step.number}
                  </span>
                )}
              </div>

              {/* Label */}
              <span
                className={`text-sm whitespace-nowrap ${
                  isDone
                    ? "font-medium text-cb-primary"
                    : isActive
                    ? "font-semibold text-cb-primary"
                    : "font-normal text-cb-secondary"
                }`}
              >
                {step.label}
              </span>
            </div>

            {/* Connecting line (not after last) */}
            {i < STEPS.length - 1 && (
              <div
                className={`flex-1 h-px min-w-[16px] ${
                  step.number < currentStep
                    ? "bg-cb-border-strong"
                    : "bg-cb-border-default"
                }`}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
