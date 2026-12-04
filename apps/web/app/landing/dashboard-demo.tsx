"use client";

import * as Tabs from "@radix-ui/react-tabs";
import {
  Activity,
  ArrowUpRight,
  Bot,
  Inbox,
  Package,
  Store,
} from "lucide-react";
import { LazyMotion, domAnimation, m, useReducedMotion } from "motion/react";
import { useState } from "react";

const views = [
  { id: "overview", label: "Overview", Icon: Activity },
  { id: "inbox", label: "Inbox", Icon: Inbox },
  { id: "orders", label: "Orders", Icon: Package },
];

const sample = {
  week: {
    label: "Last 7 days",
    values: [33, 48, 39, 68, 56, 77, 88],
    labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    total: "128",
    orders: "24",
    sales: "₹38,450",
  },
  month: {
    label: "Last 30 days",
    values: [44, 62, 53, 71, 64, 94, 83],
    labels: ["1st", "5th", "10th", "15th", "20th", "25th", "30th"],
    total: "486",
    orders: "91",
    sales: "₹1,42,200",
  },
} as const;

const inbox = [
  [
    "Website chat",
    "Is the black Oxford shirt available in XL?",
    "AI reply drafted",
  ],
  [
    "Store enquiry",
    "Can I exchange an online purchase in store?",
    "With staff",
  ],
  ["Website chat", "What are your weekend hours?", "Answered"],
] as const;

const orders = [
  ["Order #1048", "Black Oxford shirt · XL", "Awaiting payment"],
  ["Order #1047", "Canvas tote · Natural", "Payment verified"],
  ["Order #1046", "Linen shirt · M", "Fulfilled"],
] as const;

function Overview() {
  const [period, setPeriod] = useState<keyof typeof sample>("week");
  const reduceMotion = useReducedMotion();
  const data = sample[period];

  return (
    <>
      <div className="op-demo-title">
        <div>
          <p>Workspace overview</p>
          <h2>Good morning, Northline.</h2>
        </div>
        <label className="op-demo-period">
          <span className="op-sr-only">Activity period</span>
          <select
            value={period}
            onChange={(event) =>
              setPeriod(event.target.value === "month" ? "month" : "week")
            }
          >
            {Object.entries(sample).map(([key, value]) => (
              <option key={key} value={key}>
                {value.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <dl className="op-metrics">
        <div>
          <dt>Conversations</dt>
          <dd>{data.total}</dd>
        </div>
        <div>
          <dt>Confirmed orders</dt>
          <dd>{data.orders}</dd>
        </div>
        <div>
          <dt>Paid sales</dt>
          <dd>{data.sales}</dd>
        </div>
      </dl>
      <div className="op-demo-analytics">
        <div
          className="op-chart"
          aria-label={`Illustrative conversation activity, ${data.label.toLowerCase()}`}
          role="img"
        >
          <div className="op-chart-title">
            <strong>Conversation activity</strong>
            <span>
              <i /> Inbound
            </span>
          </div>
          <div className="op-chart-bars" aria-hidden="true">
            {data.values.map((height, index) => (
              <div key={index} className="op-chart-column">
                <m.div
                  className={index === 6 ? "op-bar is-current" : "op-bar"}
                  initial={false}
                  animate={{ scaleY: height / 100 }}
                  transition={{
                    duration: reduceMotion ? 0 : 0.24,
                    ease: [0.23, 1, 0.32, 1],
                  }}
                />
              </div>
            ))}
          </div>
          <div className="op-chart-labels" aria-hidden="true">
            {data.labels.map((label) => (
              <span key={label}>{label}</span>
            ))}
          </div>
        </div>
        <div className="op-demo-activity">
          <strong>Recent activity</strong>
          <ul>
            <li>
              <span>
                <Inbox size={14} /> New enquiry
              </span>
              <small>Black shirt availability</small>
            </li>
            <li>
              <span>
                <Bot size={14} /> Agent response drafted
              </span>
              <small>Store hours and returns</small>
            </li>
            <li>
              <span>
                <Package size={14} /> Payment verified
              </span>
              <small>Sample order #1047</small>
            </li>
          </ul>
        </div>
      </div>
    </>
  );
}

function DemoRecords({
  title,
  rows,
}: {
  title: string;
  rows: ReadonlyArray<readonly [string, string, string]>;
}) {
  return (
    <>
      <div className="op-demo-title">
        <div>
          <p>Sample workspace</p>
          <h2>{title}</h2>
        </div>
      </div>
      <ul className="op-demo-records">
        {rows.map(([source, description, status]) => (
          <li key={description}>
            <div>
              <strong>{source}</strong>
              <p>{description}</p>
            </div>
            <span>{status}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function DashboardDemo() {
  return (
    <LazyMotion features={domAnimation} strict>
      <section
        id="product-demo"
        className="op-demo"
        aria-label="Interactive dashboard demo"
      >
        <div className="op-demo-frame">
          <span className="op-demo-brand">
            <Store size={16} /> <strong>Northline Goods</strong>
          </span>
          <span className="op-demo-label">
            <i /> Demo workspace
          </span>
        </div>
        <Tabs.Root defaultValue="overview">
          <Tabs.List className="op-demo-tabs" aria-label="Dashboard views">
            {views.map(({ id, label, Icon }) => (
              <Tabs.Trigger className="op-demo-tab" value={id} key={id}>
                <Icon size={16} />
                {label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <Tabs.Content className="op-demo-content" value="overview">
            <Overview />
          </Tabs.Content>
          <Tabs.Content className="op-demo-content" value="inbox">
            <DemoRecords title="Unified inbox" rows={inbox} />
          </Tabs.Content>
          <Tabs.Content className="op-demo-content" value="orders">
            <DemoRecords title="Order management" rows={orders} />
          </Tabs.Content>
        </Tabs.Root>
        <div className="op-demo-caption">
          <span>Illustrative business data</span>
          <a href="#chat-demo">
            Try the assistant <ArrowUpRight size={14} />
          </a>
        </div>
      </section>
    </LazyMotion>
  );
}
