import type { LicensePlan } from "../api/billingApi";
import { motion, useReducedMotion } from "motion/react";
import s from "./PlanCard.module.css";

const money = (value: number) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(value);

const count = (value: number) => value.toLocaleString("vi-VN");

function selectLabel(selected: boolean, disabled?: boolean) {
  if (selected) return "Đã chọn gói";
  return disabled ? "Không chọn được" : "Chọn gói này";
}

type PlanCardProps = {
  plan: LicensePlan;
  name: string;
  selected: boolean;
  disabled?: boolean;
  current?: boolean;
  onSelect: (code: string) => void;
};

export default function PlanCard({
  plan,
  name,
  selected,
  disabled = false,
  current = false,
  onSelect,
}: Readonly<PlanCardProps>) {
  const reduced = useReducedMotion();
  return (
    <motion.label
      className={s.card}
      data-selected={selected}
      data-disabled={disabled}
      whileTap={reduced || disabled ? undefined : { scale: 0.985 }}
      transition={{ type: "spring", stiffness: 400, damping: 32 }}
    >
      <div className={s.heading}>
        <div>
          <span className={s.kicker}>
            {current ? "Gói hiện tại" : "Gói năm"}
          </span>
          <h3>{plan.name}</h3>
        </div>
        <input
          type="radio"
          name={name}
          value={plan.code}
          checked={selected}
          disabled={disabled}
          onChange={() => onSelect(plan.code)}
        />
      </div>
      <p className={s.description}>{plan.description}</p>
      <div className={s.price}>
        <strong>{money(plan.annualPriceVnd)}</strong>
        <span>/ năm</span>
      </div>
      <dl className={s.facts}>
        <div>
          <dt>Học sinh</dt>
          <dd>{count(plan.studentQuota)}</dd>
        </div>
        <div>
          <dt>Hạn mức AI / tháng (token)</dt>
          <dd>
            {plan.monthlyTokenQuota === null
              ? "Không giới hạn"
              : count(plan.monthlyTokenQuota)}
          </dd>
        </div>
      </dl>
      <ul className={s.benefits}>
        <li>
          <span aria-hidden="true">✓</span>Giáo viên và lớp học không giới hạn
        </li>
        <li>
          <span aria-hidden="true">✓</span>Học sinh chạy mô phỏng miễn phí
        </li>
      </ul>
      <span className={s.select}>
        {selectLabel(selected, disabled)}
      </span>
    </motion.label>
  );
}