import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { T } from "@/lib/tx";
import { legalDate } from "@/lib/legal";
import { ArrowLeft, Video } from "lucide-react";

const Terms = () => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b bg-background/95 px-5 py-3 backdrop-blur-sm">
        <button onClick={() => navigate(-1)} className="touch-target flex items-center justify-center">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-2">
          <Video className="h-6 w-6 text-primary" />
          <span className="text-lg font-bold" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
            Baby<span className="text-primary">Cam</span>.io
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-8 prose prose-sm dark:prose-invert">
        <h1>{t("terms.title")}</h1>
        <p className="text-muted-foreground">{t("terms.lastUpdated")} {legalDate(i18n.language)}</p>

        <h2>{t("terms.acceptance")}</h2>
        <p>{t("terms.acceptanceText")}</p>

        <h2>{t("terms.description")}</h2>
        <p>{t("terms.descriptionText")}</p>

        <h2>{t("terms.userAccounts")}</h2>
        <p>{t("terms.userAccountsText")}</p>

        <h2>{t("terms.privacyData")}</h2>
        <p>{t("terms.privacyDataText")} <button onClick={() => navigate("/privacy")} className="text-primary underline">{t("terms.privacyLink")}</button> {t("terms.privacyDataSuffix")}</p>

        <h2>{t("terms.acceptableUse")}</h2>
        <p>{t("terms.acceptableUseText")}</p>

        <h2>{t("terms.subscriptionPayments")}</h2>
        <p>{t("terms.subscriptionPaymentsText")}</p>

        <h2>{t("terms.disclaimerWarranties")}</h2>
        <p>{t("terms.disclaimerWarrantiesText")}</p>

        <h2>{t("terms.limitationLiability")}</h2>
        <p>{t("terms.limitationLiabilityText")}</p>

        <h2>{t("terms.changesToTerms")}</h2>
        <p>{t("terms.changesToTermsText")}</p>

        <h2>{t("terms.contact")}</h2>
        <p>{t("terms.contactText")} <strong>ceo@babycam.io</strong>.</p>

        <h2>{T("11. Eligibility and Age")}</h2>
        <p>{T("You must be at least 18 years old, or the age of legal majority where you live if that is higher, to create an account or buy a subscription. BabyCam.io is made for parents, guardians and caregivers. Children may appear on camera, but they may not hold an account.")}</p>

        <h2>{T("12. Cameras, Consent and Local Laws")}</h2>
        <p>{T("Only place cameras where you have the right to do so, and follow the recording and privacy laws where you live. Where the law requires it, tell other adults in the room, such as nannies, relatives or guests, that a camera is on. Never use BabyCam.io for hidden surveillance of adults, in bathrooms, or anywhere people expect privacy.")}</p>

        <h2>{T("13. Trademarks and Intellectual Property")}</h2>
        <p>{T("BabyCam.io™, the BabyCam name and logo, and the app's design and software belong to BabyCam.io and are protected by trademark, copyright and other laws. You may not copy, resell or reuse them without written permission. Videos and pictures you record remain yours.")}</p>

        <h2>{T("14. Ending Your Account")}</h2>
        <p>{T("You can ask us to delete your account and its data at any time by emailing ceo@babycam.io. We may suspend or close accounts that break these terms or the law.")}</p>

        <h2>{T("15. Support and Suggestions")}</h2>
        <p>{T("For help, feedback or ideas, email ceo@babycam.io. We reply as soon as we can.")}</p>

        <h2 id="free-trial">{T("16. Free Trial (60 Days)")}</h2>
        <p>{T("Every new account starts with a free trial of 60 days, counted from the day you sign up. During the trial you can use BabyCam.io at no cost. Trial accounts show ads and have the free-plan limits.")}</p>
        <p>{T("When the 60 days end, your account is locked unless you have upgraded to Pro. While it is locked you can still sign in, see your plan, upgrade and read these terms, but cameras, live viewing and sharing stop working, also for family members who watch your cameras.")}</p>
        <p>{T("We do not delete your account or recordings just because the trial ended. You can upgrade at any time to continue where you left off, or email ceo@babycam.io to have your account and data deleted.")}</p>
        <p>{T("The app shows how many days of your trial are left. The free trial is for new accounts only; opening extra accounts to get more free time is not allowed. Where this section differs from section 6, this section applies.")}</p>
      </main>

      <footer className="border-t px-5 py-6 text-center text-xs text-muted-foreground">
        {t("common.copyright", { year: new Date().getFullYear() })}
      </footer>
    </div>
  );
};

export default Terms;
