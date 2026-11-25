// src/components/LegalSuite.tsx
import { useState as useState4, useEffect as useEffect4, useRef as useRef2 } from "react";
import { createPortal as createPortal2 } from "react-dom";
import {
  ShieldAlert,
  CheckCircle2,
  AlertTriangle as AlertTriangle2,
  Send,
  Lock,
  Copy,
  Check,
  Info,
  X as X11,
  Layers
} from "lucide-react";
import { Fragment as Fragment4, jsx as jsx4, jsxs as jsxs3 } from "react/jsx-runtime";
var TakedownForm = ({
  initialTrack = "",
  onSuccess,
  isModal = false,
  onClose
}) => {
  const [formData, setFormData] = useState4({
    copyrightOwner: "",
    claimantName: "",
    claimantEmail: "",
    claimantPhone: "",
    claimantRole: "Copyright Owner",
    workTitle: "",
    infringingWork: initialTrack,
    jurisdiction: "United States / International",
    goodFaithStatement: false,
    accuracyStatement: false,
    electronicSignature: ""
  });
  const [isSubmitting, setIsSubmitting] = useState4(false);
  const [error, setError] = useState4(null);
  const [ticket, setTicket] = useState4(null);
  const [copied, setCopied] = useState4(false);
  const formTopRef = useRef2(null);
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (!formData.copyrightOwner.trim()) {
      setError("Please state the legal copyright owner or rights holding company.");
      scrollToError();
      return;
    }
    if (!formData.claimantName.trim()) {
      setError("Please provide your full legal name.");
      scrollToError();
      return;
    }
    if (!formData.claimantEmail.trim() || !formData.claimantEmail.includes("@")) {
      setError("Please provide a valid official email address for DMCA communications.");
      scrollToError();
      return;
    }
    if (!formData.workTitle.trim()) {
      setError("Please describe the copyrighted original work (Song Title, Album, or ISRC).");
      scrollToError();
      return;
    }
    if (!formData.infringingWork.trim()) {
      setError("Please provide the HeadPhonix Track ID, URL, or Title & Artist being reported.");
      scrollToError();
      return;
    }
    if (!formData.goodFaithStatement || !formData.accuracyStatement) {
      setError("You must review and check both legal sworn statements under penalty of perjury.");
      scrollToError();
      return;
    }
    if (!formData.electronicSignature.trim()) {
      setError("Please type your legal name as an electronic signature.");
      scrollToError();
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/legal/takedown", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData)
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data?.error?.message || data?.message || "Failed to submit notice.");
      }
      setTicket(data.data);
      if (onSuccess) {
        onSuccess(data.data.ticketId);
      }
    } catch (err) {
      setError(err.message || "Network error while submitting takedown notice.");
      scrollToError();
    } finally {
      setIsSubmitting(false);
    }
  };
  const scrollToError = () => {
    if (formTopRef.current) {
      formTopRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };
  const copyTicketId = () => {
    if (!ticket) return;
    navigator.clipboard.writeText(ticket.ticketId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2e3);
  };
  if (ticket) {
    return /* @__PURE__ */ jsxs3("div", { className: "w-full max-w-3xl mx-auto bg-[#141414] border border-white/25 rounded-2xl sm:rounded-3xl p-5 sm:p-8 text-left shadow-2xl space-y-6", children: [
      /* @__PURE__ */ jsxs3("div", { className: "flex items-start sm:items-center justify-between gap-4", children: [
        /* @__PURE__ */ jsxs3("div", { className: "flex items-center gap-3 text-white", children: [
          /* @__PURE__ */ jsx4("div", { className: "w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-white/10 border border-white/25 flex items-center justify-center flex-shrink-0", children: /* @__PURE__ */ jsx4(CheckCircle2, { className: "w-6 h-6 sm:w-7 sm:h-7 text-white" }) }),
          /* @__PURE__ */ jsxs3("div", { children: [
            /* @__PURE__ */ jsx4("h3", { className: "text-lg sm:text-2xl font-bold text-white tracking-tight", children: "DMCA Takedown Notice Filed" }),
            /* @__PURE__ */ jsx4("p", { className: "text-xs sm:text-sm text-neutral-400", children: "Logged into official compliance review queue" })
          ] })
        ] }),
        isModal && onClose && /* @__PURE__ */ jsx4(
          "button",
          {
            onClick: onClose,
            className: "p-2 rounded-full bg-white/5 hover:bg-white/10 text-neutral-400 hover:text-white transition-colors",
            children: /* @__PURE__ */ jsx4(X11, { className: "w-5 h-5" })
          }
        )
      ] }),
      /* @__PURE__ */ jsxs3("div", { className: "bg-black/60 border border-white/10 rounded-2xl p-4 sm:p-5 space-y-3", children: [
        /* @__PURE__ */ jsxs3("div", { className: "flex items-center justify-between", children: [
          /* @__PURE__ */ jsx4("span", { className: "text-xs uppercase font-bold tracking-wider text-neutral-400", children: "Notice Ticket Reference" }),
          /* @__PURE__ */ jsxs3(
            "button",
            {
              type: "button",
              onClick: copyTicketId,
              className: "inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-white/15 text-xs text-white hover:text-neutral-200 font-semibold cursor-pointer border border-white/25 transition-colors",
              children: [
                copied ? /* @__PURE__ */ jsx4(Check, { className: "w-3.5 h-3.5" }) : /* @__PURE__ */ jsx4(Copy, { className: "w-3.5 h-3.5" }),
                /* @__PURE__ */ jsx4("span", { children: copied ? "Copied" : "Copy Ticket ID" })
              ]
            }
          )
        ] }),
        /* @__PURE__ */ jsx4("div", { className: "font-mono text-xl sm:text-2xl font-bold text-white tracking-wider break-all select-all", children: ticket.ticketId }),
        /* @__PURE__ */ jsxs3("div", { className: "text-xs text-neutral-400 flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 border-t border-white/5", children: [
          /* @__PURE__ */ jsxs3("span", { children: [
            "Received: ",
            /* @__PURE__ */ jsx4("strong", { className: "text-neutral-200 font-mono", children: new Date(ticket.receivedAt).toLocaleString() })
          ] }),
          /* @__PURE__ */ jsxs3("span", { children: [
            "Contact: ",
            /* @__PURE__ */ jsx4("strong", { className: "text-neutral-200", children: ticket.claimantEmail })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxs3("div", { className: "space-y-3 text-xs sm:text-sm text-neutral-300 leading-relaxed bg-[#1a1a1a] border border-white/5 rounded-2xl p-4 sm:p-5", children: [
        /* @__PURE__ */ jsxs3("h4", { className: "font-semibold text-white flex items-center gap-2", children: [
          /* @__PURE__ */ jsx4(Info, { className: "w-4 h-4 text-white" }),
          /* @__PURE__ */ jsx4("span", { children: "Investigation & Delisting Procedure" })
        ] }),
        /* @__PURE__ */ jsxs3("ul", { className: "space-y-2 text-xs text-neutral-400 pl-1", children: [
          /* @__PURE__ */ jsxs3("li", { className: "flex items-start gap-2", children: [
            /* @__PURE__ */ jsx4("span", { className: "w-1.5 h-1.5 rounded-full bg-white mt-1.5 flex-shrink-0" }),
            /* @__PURE__ */ jsx4("span", { children: "Compliance officers inspect the reported track metadata and resolving stream endpoint." })
          ] }),
          /* @__PURE__ */ jsxs3("li", { className: "flex items-start gap-2", children: [
            /* @__PURE__ */ jsx4("span", { className: "w-1.5 h-1.5 rounded-full bg-white mt-1.5 flex-shrink-0" }),
            /* @__PURE__ */ jsxs3("span", { children: [
              "Verified entries are expedited for catalog delisting and stream link blocking within ",
              /* @__PURE__ */ jsx4("strong", { children: "24 to 48 business hours" }),
              "."
            ] })
          ] }),
          /* @__PURE__ */ jsxs3("li", { className: "flex items-start gap-2", children: [
            /* @__PURE__ */ jsx4("span", { className: "w-1.5 h-1.5 rounded-full bg-white mt-1.5 flex-shrink-0" }),
            /* @__PURE__ */ jsxs3("span", { children: [
              "A confirmation record is permanently logged against ticket reference ",
              /* @__PURE__ */ jsx4("strong", { className: "text-white font-mono", children: ticket.ticketId }),
              "."
            ] })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxs3("div", { className: "flex flex-col sm:flex-row items-center justify-between gap-3 pt-2", children: [
        /* @__PURE__ */ jsx4(
          "button",
          {
            type: "button",
            onClick: () => {
              setTicket(null);
              setFormData({
                copyrightOwner: "",
                claimantName: "",
                claimantEmail: "",
                claimantPhone: "",
                claimantRole: "Copyright Owner",
                workTitle: "",
                infringingWork: "",
                jurisdiction: "United States / International",
                goodFaithStatement: false,
                accuracyStatement: false,
                electronicSignature: ""
              });
            },
            className: "w-full sm:w-auto px-6 py-3 bg-neutral-800 hover:bg-neutral-700 active:scale-95 text-white rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer text-center",
            children: "Submit Another Notice"
          }
        ),
        isModal && onClose && /* @__PURE__ */ jsx4(
          "button",
          {
            type: "button",
            onClick: onClose,
            className: "w-full sm:w-auto px-6 py-3 bg-white text-black hover:bg-neutral-200 active:scale-95 rounded-full text-xs sm:text-sm font-bold transition-all cursor-pointer text-center",
            children: "Done & Close"
          }
        )
      ] })
    ] });
  }
  return /* @__PURE__ */ jsx4("div", { ref: formTopRef, className: "w-full max-w-3xl mx-auto", children: /* @__PURE__ */ jsxs3(
    "form",
    {
      onSubmit: handleSubmit,
      className: "w-full bg-[#141414] border border-white/10 rounded-2xl sm:rounded-3xl p-4 sm:p-6 md:p-8 space-y-6 text-left shadow-2xl relative",
      children: [
        /* @__PURE__ */ jsxs3("div", { className: "border-b border-white/10 pb-5", children: [
          /* @__PURE__ */ jsxs3("div", { className: "flex items-start justify-between gap-3", children: [
            /* @__PURE__ */ jsxs3("div", { children: [
              /* @__PURE__ */ jsxs3("div", { className: "inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-bold uppercase tracking-wider mb-2", children: [
                /* @__PURE__ */ jsx4(ShieldAlert, { className: "w-3.5 h-3.5" }),
                /* @__PURE__ */ jsx4("span", { children: "DMCA Intake & Takedown Portal" })
              ] }),
              /* @__PURE__ */ jsx4("h3", { className: "text-xl sm:text-2xl md:text-3xl font-extrabold text-white tracking-tight", children: "Report Copyright Infringement" }),
              /* @__PURE__ */ jsx4("p", { className: "text-xs sm:text-sm text-neutral-400 mt-1 leading-relaxed", children: "Submit an official notice of claimed infringement under 17 U.S.C. \xA7 512(c) and international intellectual property legislation." })
            ] }),
            isModal && onClose && /* @__PURE__ */ jsx4(
              "button",
              {
                type: "button",
                onClick: onClose,
                className: "p-2 rounded-full bg-white/5 hover:bg-white/10 text-neutral-400 hover:text-white transition-colors",
                "aria-label": "Close modal",
                children: /* @__PURE__ */ jsx4(X11, { className: "w-5 h-5" })
              }
            )
          ] }),
          /* @__PURE__ */ jsxs3("div", { className: "mt-4 p-3.5 sm:p-4 bg-amber-950/30 border border-amber-500/30 rounded-xl text-amber-200 text-xs leading-relaxed space-y-1.5", children: [
            /* @__PURE__ */ jsxs3("div", { className: "font-bold uppercase tracking-wider text-amber-300 text-[11px] sm:text-xs flex items-center gap-1.5", children: [
              /* @__PURE__ */ jsx4(Layers, { className: "w-3.5 h-3.5 text-amber-400 flex-shrink-0" }),
              /* @__PURE__ */ jsx4("span", { children: "Official Non-Piracy & Content Aggregation Notice" })
            ] }),
            /* @__PURE__ */ jsxs3("p", { className: "text-neutral-300 text-[11px] sm:text-xs", children: [
              "HeadPhonix strictly does ",
              /* @__PURE__ */ jsx4("strong", { children: "NOT engage in piracy" }),
              " and does ",
              /* @__PURE__ */ jsx4("strong", { children: "NOT host, download, copy, rip, or store copyrighted audio media" }),
              " on its servers. HeadPhonix operates exclusively as an audio search indexer and client aggregator that displays public metadata and stream links provided by external music platforms and official music APIs where songs are originally hosted. Completing this form initiates swift delisting from our search index and blocks resolving streams."
            ] })
          ] })
        ] }),
        error && /* @__PURE__ */ jsxs3("div", { className: "p-4 bg-rose-950/50 border border-rose-500/40 rounded-xl text-rose-200 text-xs sm:text-sm flex items-start gap-3 animate-in fade-in", children: [
          /* @__PURE__ */ jsx4(AlertTriangle2, { className: "w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" }),
          /* @__PURE__ */ jsxs3("div", { className: "flex-1", children: [
            /* @__PURE__ */ jsx4("div", { className: "font-semibold text-rose-300 mb-0.5", children: "Verification Error" }),
            /* @__PURE__ */ jsx4("div", { children: error })
          ] })
        ] }),
        /* @__PURE__ */ jsxs3("div", { className: "space-y-3", children: [
          /* @__PURE__ */ jsxs3("div", { className: "flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-400 border-b border-white/5 pb-1.5", children: [
            /* @__PURE__ */ jsx4("span", { className: "w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[10px] text-white", children: "1" }),
            /* @__PURE__ */ jsx4("span", { children: "Copyright Holder & Claimant Contact" })
          ] }),
          /* @__PURE__ */ jsxs3("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4", children: [
            /* @__PURE__ */ jsxs3("div", { children: [
              /* @__PURE__ */ jsxs3("label", { className: "block text-xs font-semibold text-neutral-300 mb-1.5", children: [
                "Copyright Owner / Organization ",
                /* @__PURE__ */ jsx4("span", { className: "text-rose-400", children: "*" })
              ] }),
              /* @__PURE__ */ jsx4(
                "input",
                {
                  type: "text",
                  required: true,
                  placeholder: "e.g. Universal Music Group, Sony, or Artist Name",
                  value: formData.copyrightOwner,
                  onChange: (e) => setFormData({ ...formData, copyrightOwner: e.target.value }),
                  className: "w-full px-3.5 py-2.5 sm:py-3 bg-black/50 border border-white/15 rounded-xl text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white focus:ring-1 focus:ring-white transition-all"
                }
              )
            ] }),
            /* @__PURE__ */ jsxs3("div", { children: [
              /* @__PURE__ */ jsxs3("label", { className: "block text-xs font-semibold text-neutral-300 mb-1.5", children: [
                "Your Legal Role ",
                /* @__PURE__ */ jsx4("span", { className: "text-rose-400", children: "*" })
              ] }),
              /* @__PURE__ */ jsxs3(
                "select",
                {
                  value: formData.claimantRole,
                  onChange: (e) => setFormData({ ...formData, claimantRole: e.target.value }),
                  className: "w-full px-3.5 py-2.5 sm:py-3 bg-[#1e1e1e] border border-white/15 rounded-xl text-sm text-white focus:outline-none focus:border-white focus:ring-1 focus:ring-white transition-all",
                  children: [
                    /* @__PURE__ */ jsx4("option", { value: "Copyright Owner", children: "Direct Copyright Owner / Creator" }),
                    /* @__PURE__ */ jsx4("option", { value: "Authorized Legal Counsel", children: "Authorized Legal Counsel" }),
                    /* @__PURE__ */ jsx4("option", { value: "Exclusive Rights Agent", children: "Exclusive Rights Agent / Distributor" }),
                    /* @__PURE__ */ jsx4("option", { value: "Publishing Administrator", children: "Publishing Administrator" })
                  ]
                }
              )
            ] }),
            /* @__PURE__ */ jsxs3("div", { children: [
              /* @__PURE__ */ jsxs3("label", { className: "block text-xs font-semibold text-neutral-300 mb-1.5", children: [
                "Claimant Legal Name ",
                /* @__PURE__ */ jsx4("span", { className: "text-rose-400", children: "*" })
              ] }),
              /* @__PURE__ */ jsx4(
                "input",
                {
                  type: "text",
                  required: true,
                  placeholder: "Full First and Last Name",
                  value: formData.claimantName,
                  onChange: (e) => setFormData({ ...formData, claimantName: e.target.value }),
                  className: "w-full px-3.5 py-2.5 sm:py-3 bg-black/50 border border-white/15 rounded-xl text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white focus:ring-1 focus:ring-white transition-all"
                }
              )
            ] }),
            /* @__PURE__ */ jsxs3("div", { children: [
              /* @__PURE__ */ jsxs3("label", { className: "block text-xs font-semibold text-neutral-300 mb-1.5", children: [
                "Official Email Address ",
                /* @__PURE__ */ jsx4("span", { className: "text-rose-400", children: "*" })
              ] }),
              /* @__PURE__ */ jsx4(
                "input",
                {
                  type: "email",
                  required: true,
                  placeholder: "legal@company.com",
                  value: formData.claimantEmail,
                  onChange: (e) => setFormData({ ...formData, claimantEmail: e.target.value }),
                  className: "w-full px-3.5 py-2.5 sm:py-3 bg-black/50 border border-white/15 rounded-xl text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white focus:ring-1 focus:ring-white transition-all"
                }
              )
            ] }),
            /* @__PURE__ */ jsxs3("div", { children: [
              /* @__PURE__ */ jsx4("label", { className: "block text-xs font-semibold text-neutral-300 mb-1.5", children: "Phone Number (Optional)" }),
              /* @__PURE__ */ jsx4(
                "input",
                {
                  type: "tel",
                  placeholder: "+1 (555) 000-0000",
                  value: formData.claimantPhone,
                  onChange: (e) => setFormData({ ...formData, claimantPhone: e.target.value }),
                  className: "w-full px-3.5 py-2.5 sm:py-3 bg-black/50 border border-white/15 rounded-xl text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white focus:ring-1 focus:ring-white transition-all"
                }
              )
            ] }),
            /* @__PURE__ */ jsxs3("div", { children: [
              /* @__PURE__ */ jsx4("label", { className: "block text-xs font-semibold text-neutral-300 mb-1.5", children: "Country / Legal Jurisdiction" }),
              /* @__PURE__ */ jsx4(
                "input",
                {
                  type: "text",
                  placeholder: "e.g. United States, India, EU, Worldwide",
                  value: formData.jurisdiction,
                  onChange: (e) => setFormData({ ...formData, jurisdiction: e.target.value }),
                  className: "w-full px-3.5 py-2.5 sm:py-3 bg-black/50 border border-white/15 rounded-xl text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white focus:ring-1 focus:ring-white transition-all"
                }
              )
            ] })
          ] })
        ] }),
        /* @__PURE__ */ jsxs3("div", { className: "space-y-3 pt-2", children: [
          /* @__PURE__ */ jsxs3("div", { className: "flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-400 border-b border-white/5 pb-1.5", children: [
            /* @__PURE__ */ jsx4("span", { className: "w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[10px] text-white", children: "2" }),
            /* @__PURE__ */ jsx4("span", { children: "Work Identification & Source Location" })
          ] }),
          /* @__PURE__ */ jsxs3("div", { className: "space-y-3.5", children: [
            /* @__PURE__ */ jsxs3("div", { children: [
              /* @__PURE__ */ jsxs3("label", { className: "block text-xs font-semibold text-neutral-300 mb-1.5", children: [
                "Original Copyrighted Work Description ",
                /* @__PURE__ */ jsx4("span", { className: "text-rose-400", children: "*" })
              ] }),
              /* @__PURE__ */ jsx4(
                "textarea",
                {
                  required: true,
                  rows: 2,
                  placeholder: "Exact Song Title, Artist Name, Album, ISRC, or Link to official authorized release verifying your ownership.",
                  value: formData.workTitle,
                  onChange: (e) => setFormData({ ...formData, workTitle: e.target.value }),
                  className: "w-full px-3.5 py-2.5 bg-black/50 border border-white/15 rounded-xl text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white focus:ring-1 focus:ring-white transition-all resize-none"
                }
              )
            ] }),
            /* @__PURE__ */ jsxs3("div", { children: [
              /* @__PURE__ */ jsxs3("label", { className: "block text-xs font-semibold text-neutral-300 mb-1.5", children: [
                "Location on HeadPhonix (Track Title, Artist, or URL) ",
                /* @__PURE__ */ jsx4("span", { className: "text-rose-400", children: "*" })
              ] }),
              /* @__PURE__ */ jsx4(
                "textarea",
                {
                  required: true,
                  rows: 2,
                  placeholder: "Paste the HeadPhonix Track ID, URL, or Title & Artist combination as shown in HeadPhonix search.",
                  value: formData.infringingWork,
                  onChange: (e) => setFormData({ ...formData, infringingWork: e.target.value }),
                  className: "w-full px-3.5 py-2.5 bg-black/50 border border-white/15 rounded-xl text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white focus:ring-1 focus:ring-white transition-all resize-none"
                }
              )
            ] })
          ] })
        ] }),
        /* @__PURE__ */ jsxs3("div", { className: "space-y-3 pt-2", children: [
          /* @__PURE__ */ jsxs3("div", { className: "flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-400 border-b border-white/5 pb-1.5", children: [
            /* @__PURE__ */ jsx4("span", { className: "w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[10px] text-white", children: "3" }),
            /* @__PURE__ */ jsx4("span", { children: "Sworn Legal Declarations" })
          ] }),
          /* @__PURE__ */ jsxs3("div", { className: "space-y-2.5", children: [
            /* @__PURE__ */ jsxs3("label", { className: "flex items-start gap-3 p-3.5 sm:p-4 rounded-xl bg-black/40 border border-white/10 hover:border-white/20 transition-all cursor-pointer select-none", children: [
              /* @__PURE__ */ jsx4(
                "input",
                {
                  type: "checkbox",
                  required: true,
                  checked: formData.goodFaithStatement,
                  onChange: (e) => setFormData({ ...formData, goodFaithStatement: e.target.checked }),
                  className: "mt-1 w-4 h-4 rounded border-white/20 text-white accent-white focus:ring-0 focus:ring-offset-0 bg-neutral-900 cursor-pointer flex-shrink-0"
                }
              ),
              /* @__PURE__ */ jsxs3("span", { className: "text-xs sm:text-sm text-neutral-300 leading-relaxed", children: [
                "I have a ",
                /* @__PURE__ */ jsx4("strong", { children: "good-faith belief" }),
                " that use of the copyrighted material in the manner complained of is not authorized by the copyright owner, its agent, or the law."
              ] })
            ] }),
            /* @__PURE__ */ jsxs3("label", { className: "flex items-start gap-3 p-3.5 sm:p-4 rounded-xl bg-black/40 border border-white/10 hover:border-white/20 transition-all cursor-pointer select-none", children: [
              /* @__PURE__ */ jsx4(
                "input",
                {
                  type: "checkbox",
                  required: true,
                  checked: formData.accuracyStatement,
                  onChange: (e) => setFormData({ ...formData, accuracyStatement: e.target.checked }),
                  className: "mt-1 w-4 h-4 rounded border-white/20 text-white accent-white focus:ring-0 focus:ring-offset-0 bg-neutral-900 cursor-pointer flex-shrink-0"
                }
              ),
              /* @__PURE__ */ jsxs3("span", { className: "text-xs sm:text-sm text-neutral-300 leading-relaxed", children: [
                "I swear, ",
                /* @__PURE__ */ jsx4("strong", { children: "under penalty of perjury" }),
                ", that the information in this notice is accurate and that I am the copyright owner or authorized to act on behalf of the owner."
              ] })
            ] })
          ] })
        ] }),
        /* @__PURE__ */ jsxs3("div", { className: "space-y-3 pt-2", children: [
          /* @__PURE__ */ jsxs3("div", { className: "flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-400 border-b border-white/5 pb-1.5", children: [
            /* @__PURE__ */ jsx4("span", { className: "w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[10px] text-white", children: "4" }),
            /* @__PURE__ */ jsx4("span", { children: "Electronic Signature" })
          ] }),
          /* @__PURE__ */ jsxs3("div", { children: [
            /* @__PURE__ */ jsxs3("label", { className: "block text-xs font-semibold text-neutral-300 mb-1.5", children: [
              "Type Full Legal Name ",
              /* @__PURE__ */ jsx4("span", { className: "text-rose-400", children: "*" })
            ] }),
            /* @__PURE__ */ jsxs3("div", { className: "relative", children: [
              /* @__PURE__ */ jsx4(
                "input",
                {
                  type: "text",
                  required: true,
                  placeholder: "/s/ Full Legal Name",
                  value: formData.electronicSignature,
                  onChange: (e) => setFormData({ ...formData, electronicSignature: e.target.value }),
                  className: "w-full px-3.5 py-2.5 sm:py-3 bg-black/50 border border-white/15 rounded-xl text-sm font-mono text-white placeholder:text-neutral-500 focus:outline-none focus:border-white focus:ring-1 focus:ring-white transition-all"
                }
              ),
              /* @__PURE__ */ jsx4(Lock, { className: "w-4 h-4 text-neutral-500 absolute right-3.5 top-3 sm:top-3.5 pointer-events-none" })
            ] }),
            /* @__PURE__ */ jsx4("p", { className: "text-[11px] text-neutral-500 mt-1", children: "Typing your legal name constitutes an electronic signature under the U.S. E-SIGN Act and international digital signature laws." })
          ] })
        ] }),
        /* @__PURE__ */ jsxs3("div", { className: "pt-4 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4", children: [
          /* @__PURE__ */ jsx4("p", { className: "text-[11px] sm:text-xs text-neutral-400 text-center sm:text-left leading-normal", children: "Notices are processed per 17 U.S.C. \xA7 512 and verified within 24-48 business hours." }),
          /* @__PURE__ */ jsx4(
            "button",
            {
              type: "submit",
              disabled: isSubmitting,
              className: "w-full sm:w-auto px-8 py-3.5 bg-rose-600 hover:bg-rose-500 active:scale-95 text-white font-bold text-xs sm:text-sm rounded-full shadow-xl shadow-rose-950/50 hover:shadow-rose-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 flex-shrink-0",
              children: isSubmitting ? /* @__PURE__ */ jsxs3(Fragment4, { children: [
                /* @__PURE__ */ jsx4("div", { className: "w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" }),
                /* @__PURE__ */ jsx4("span", { children: "Processing Notice..." })
              ] }) : /* @__PURE__ */ jsxs3(Fragment4, { children: [
                /* @__PURE__ */ jsx4(Send, { className: "w-4 h-4" }),
                /* @__PURE__ */ jsx4("span", { children: "Submit Official DMCA Notice" })
              ] })
            }
          )
        ] })
      ]
    }
  ) });
};
var SecurityReportForm = () => {
  const [formData, setFormData] = useState4({
    reporterName: "",
    reporterEmail: "",
    reportType: "vulnerability",
    severity: "medium",
    description: "",
    stepsToReproduce: ""
  });
  const [isSubmitting, setIsSubmitting] = useState4(false);
  const [error, setError] = useState4(null);
  const [reportResult, setReportResult] = useState4(null);
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (!formData.reporterEmail.trim() || !formData.reporterEmail.includes("@")) {
      setError("Please provide a valid contact email address.");
      return;
    }
    if (!formData.description.trim()) {
      setError("Please provide a description of the issue or inquiry.");
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/legal/security-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData)
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data?.error?.message || data?.message || "Failed to submit report.");
      }
      setReportResult(data.data);
    } catch (err) {
      setError(err.message || "Network error while submitting report.");
    } finally {
      setIsSubmitting(false);
    }
  };
  if (reportResult) {
    return /* @__PURE__ */ jsxs3("div", { className: "w-full max-w-3xl mx-auto bg-[#141414] border border-white/25 rounded-2xl sm:rounded-3xl p-6 sm:p-8 text-left shadow-2xl space-y-4", children: [
      /* @__PURE__ */ jsxs3("div", { className: "flex items-center gap-3 text-white", children: [
        /* @__PURE__ */ jsx4(CheckCircle2, { className: "w-8 h-8 flex-shrink-0" }),
        /* @__PURE__ */ jsxs3("div", { children: [
          /* @__PURE__ */ jsx4("h3", { className: "text-xl font-bold text-white", children: "Report Successfully Logged" }),
          /* @__PURE__ */ jsxs3("p", { className: "text-sm text-neutral-400", children: [
            "Reference: ",
            /* @__PURE__ */ jsx4("span", { className: "font-mono text-white", children: reportResult.reportId })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxs3("p", { className: "text-sm text-neutral-300 leading-relaxed", children: [
        reportResult.message,
        " We appreciate your partnership in maintaining the integrity and privacy of HeadPhonix."
      ] }),
      /* @__PURE__ */ jsx4(
        "button",
        {
          type: "button",
          onClick: () => {
            setReportResult(null);
            setFormData({
              reporterName: "",
              reporterEmail: "",
              reportType: "vulnerability",
              severity: "medium",
              description: "",
              stepsToReproduce: ""
            });
          },
          className: "px-5 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded-full text-xs font-bold transition-colors cursor-pointer",
          children: "Submit Another Inquiry"
        }
      )
    ] });
  }
  return /* @__PURE__ */ jsxs3("form", { onSubmit: handleSubmit, className: "w-full max-w-3xl mx-auto bg-[#141414] border border-white/10 rounded-2xl sm:rounded-3xl p-4 sm:p-6 md:p-8 space-y-5 text-left shadow-xl", children: [
    /* @__PURE__ */ jsxs3("div", { className: "border-b border-white/10 pb-3", children: [
      /* @__PURE__ */ jsxs3("div", { className: "flex items-center gap-2 text-cyan-400 mb-1", children: [
        /* @__PURE__ */ jsx4(Lock, { className: "w-4 h-4" }),
        /* @__PURE__ */ jsx4("span", { className: "text-xs uppercase font-bold tracking-wider", children: "Responsible Disclosure & Privacy" })
      ] }),
      /* @__PURE__ */ jsx4("h3", { className: "text-xl sm:text-2xl font-bold text-white", children: "Security Vulnerability or Privacy Report" }),
      /* @__PURE__ */ jsx4("p", { className: "text-xs text-neutral-400 mt-0.5", children: "Report technical vulnerabilities, data handling inquiries, or local cache deletion requests privately." })
    ] }),
    error && /* @__PURE__ */ jsx4("div", { className: "p-3 bg-rose-950/40 border border-rose-500/40 rounded-xl text-rose-300 text-xs", children: error }),
    /* @__PURE__ */ jsxs3("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-4", children: [
      /* @__PURE__ */ jsxs3("div", { children: [
        /* @__PURE__ */ jsx4("label", { className: "block text-xs font-semibold text-neutral-300 mb-1.5", children: "Your Name / Handle (Optional)" }),
        /* @__PURE__ */ jsx4(
          "input",
          {
            type: "text",
            placeholder: "Security Researcher or Name",
            value: formData.reporterName,
            onChange: (e) => setFormData({ ...formData, reporterName: e.target.value }),
            className: "w-full px-3.5 py-2.5 bg-black/40 border border-white/15 rounded-xl text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white"
          }
        )
      ] }),
      /* @__PURE__ */ jsxs3("div", { children: [
        /* @__PURE__ */ jsxs3("label", { className: "block text-xs font-semibold text-neutral-300 mb-1.5", children: [
          "Contact Email ",
          /* @__PURE__ */ jsx4("span", { className: "text-rose-400", children: "*" })
        ] }),
        /* @__PURE__ */ jsx4(
          "input",
          {
            type: "email",
            required: true,
            placeholder: "researcher@example.com",
            value: formData.reporterEmail,
            onChange: (e) => setFormData({ ...formData, reporterEmail: e.target.value }),
            className: "w-full px-3.5 py-2.5 bg-black/40 border border-white/15 rounded-xl text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white"
          }
        )
      ] }),
      /* @__PURE__ */ jsxs3("div", { children: [
        /* @__PURE__ */ jsx4("label", { className: "block text-xs font-semibold text-neutral-300 mb-1.5", children: "Report Category" }),
        /* @__PURE__ */ jsxs3(
          "select",
          {
            value: formData.reportType,
            onChange: (e) => setFormData({ ...formData, reportType: e.target.value }),
            className: "w-full px-3.5 py-2.5 bg-[#202020] border border-white/15 rounded-xl text-sm text-white focus:outline-none focus:border-white",
            children: [
              /* @__PURE__ */ jsx4("option", { value: "vulnerability", children: "Security Vulnerability (XSS, Auth, API)" }),
              /* @__PURE__ */ jsx4("option", { value: "privacy_inquiry", children: "Privacy / Data Handling Inquiry" }),
              /* @__PURE__ */ jsx4("option", { value: "data_request", children: "Account / Cloud Data Deletion Request" }),
              /* @__PURE__ */ jsx4("option", { value: "other_security", children: "Other Security or Infrastructure Finding" })
            ]
          }
        )
      ] }),
      /* @__PURE__ */ jsxs3("div", { children: [
        /* @__PURE__ */ jsx4("label", { className: "block text-xs font-semibold text-neutral-300 mb-1.5", children: "Estimated Severity" }),
        /* @__PURE__ */ jsxs3(
          "select",
          {
            value: formData.severity,
            onChange: (e) => setFormData({ ...formData, severity: e.target.value }),
            className: "w-full px-3.5 py-2.5 bg-[#202020] border border-white/15 rounded-xl text-sm text-white focus:outline-none focus:border-white",
            children: [
              /* @__PURE__ */ jsx4("option", { value: "low", children: "Low (Cosmetic, minor header missing)" }),
              /* @__PURE__ */ jsx4("option", { value: "medium", children: "Medium (Potential data leakage, bypass)" }),
              /* @__PURE__ */ jsx4("option", { value: "high", children: "High (Privilege escalation, auth flaw)" }),
              /* @__PURE__ */ jsx4("option", { value: "critical", children: "Critical (Remote code execution)" })
            ]
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ jsxs3("div", { children: [
      /* @__PURE__ */ jsxs3("label", { className: "block text-xs font-semibold text-neutral-300 mb-1.5", children: [
        "Summary & Technical Description ",
        /* @__PURE__ */ jsx4("span", { className: "text-rose-400", children: "*" })
      ] }),
      /* @__PURE__ */ jsx4(
        "textarea",
        {
          required: true,
          rows: 3,
          placeholder: "Describe the flaw, affected endpoint, and theoretical impact...",
          value: formData.description,
          onChange: (e) => setFormData({ ...formData, description: e.target.value }),
          className: "w-full px-3.5 py-2.5 bg-black/40 border border-white/15 rounded-xl text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-white resize-none"
        }
      )
    ] }),
    /* @__PURE__ */ jsxs3("div", { children: [
      /* @__PURE__ */ jsx4("label", { className: "block text-xs font-semibold text-neutral-300 mb-1.5", children: "Steps to Reproduce / Proof of Concept" }),
      /* @__PURE__ */ jsx4(
        "textarea",
        {
          rows: 3,
          placeholder: "1. Navigate to... 2. Inspect request... 3. Notice behavior...",
          value: formData.stepsToReproduce,
          onChange: (e) => setFormData({ ...formData, stepsToReproduce: e.target.value }),
          className: "w-full px-3.5 py-2.5 bg-black/40 border border-white/15 rounded-xl text-sm font-mono text-white placeholder:text-neutral-500 focus:outline-none focus:border-white resize-none"
        }
      )
    ] }),
    /* @__PURE__ */ jsxs3("div", { className: "flex flex-col sm:flex-row items-center justify-between gap-3 pt-2", children: [
      /* @__PURE__ */ jsx4("p", { className: "text-[11px] text-neutral-500", children: "All vulnerability disclosures remain strictly private until a fix is published." }),
      /* @__PURE__ */ jsxs3(
        "button",
        {
          type: "submit",
          disabled: isSubmitting,
          className: "w-full sm:w-auto px-6 py-2.5 bg-cyan-600 hover:bg-cyan-500 active:scale-95 text-white font-bold text-xs rounded-full shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50",
          children: [
            /* @__PURE__ */ jsx4(Send, { className: "w-3.5 h-3.5" }),
            /* @__PURE__ */ jsx4("span", { children: isSubmitting ? "Sending..." : "Submit Report" })
          ]
        }
      )
    ] })
  ] });
};
var LegalSuiteManager = () => {
  const [takedownContainer, setTakedownContainer] = useState4(null);
  const [securityContainer, setSecurityContainer] = useState4(null);
  const [isModalOpen, setIsModalOpen] = useState4(false);
  useEffect4(() => {
    const handleGlobalClick = (e) => {
      const target = e.target?.closest('a, button, [role="button"]');
      if (!target) return;
      const href = target.getAttribute("href") || "";
      const text = (target.textContent || "").trim();
      const id3 = target.id || "";
      const isDmcaAction = href === "#report-copyright" || id3 === "btn-open-dmca-takedown" || text.includes("Open DMCA Takedown Intake Form") || text.includes("Open DMCA Policy") || text.includes("Submit DMCA Notice") || text.includes("Submit Takedown");
      if (isDmcaAction) {
        e.preventDefault();
        e.stopPropagation();
        let navigated = false;
        if (typeof window.__spotizNavigate === "function") {
          try {
            window.__spotizNavigate({ type: "info", pageId: "report-copyright" });
            navigated = true;
          } catch (err) {
            console.warn("__spotizNavigate call failed:", err);
          }
        }
        window.dispatchEvent(new CustomEvent("spotiz:navigate", {
          detail: { type: "info", pageId: "report-copyright" }
        }));
        setTimeout(() => {
          const mainEl = document.querySelector("main");
          if (mainEl) {
            mainEl.scrollTo({ top: 0, behavior: "smooth" });
          }
          const formContainer = document.getElementById("takedown-form-container");
          if (formContainer) {
            formContainer.scrollIntoView({ behavior: "smooth", block: "start" });
          } else if (!navigated) {
            setIsModalOpen(true);
          }
        }, 120);
      }
    };
    const handleOpenModal = () => {
      setIsModalOpen(true);
    };
    document.addEventListener("click", handleGlobalClick, true);
    window.addEventListener("spotiz:open-dmca-modal", handleOpenModal);
    return () => {
      document.removeEventListener("click", handleGlobalClick, true);
      window.removeEventListener("spotiz:open-dmca-modal", handleOpenModal);
    };
  }, []);
  useEffect4(() => {
    const scanContainers = () => {
      const tc4 = document.getElementById("takedown-form-container");
      const sc4 = document.getElementById("security-form-container");
      setTakedownContainer(tc4);
      setSecurityContainer(sc4);
    };
    scanContainers();
    const observer = new MutationObserver(scanContainers);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return /* @__PURE__ */ jsxs3(Fragment4, { children: [
    takedownContainer && createPortal2(/* @__PURE__ */ jsx4(TakedownForm, {}), takedownContainer),
    securityContainer && createPortal2(/* @__PURE__ */ jsx4(SecurityReportForm, {}), securityContainer),
    isModalOpen && createPortal2(
      /* @__PURE__ */ jsx4("div", { className: "fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md overflow-y-auto animate-in fade-in", children: /* @__PURE__ */ jsx4("div", { className: "relative w-full max-w-3xl max-h-[92vh] overflow-y-auto my-auto custom-scrollbar", children: /* @__PURE__ */ jsx4(TakedownForm, { isModal: true, onClose: () => setIsModalOpen(false) }) }) }),
      document.body
    )
  ] });
};

export { LegalSuiteManager };
