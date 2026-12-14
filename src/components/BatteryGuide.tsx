import { Battery, BatteryCharging, Smartphone, Zap } from "lucide-react";
import { T } from "@/lib/tx";
import { Card } from "@/components/ui/card";

const BatteryGuide = () => {
  const tips = [
    { icon: "🔌", title: T("Keep Plugged In"), desc: T("Always keep the camera phone connected to a charger") },
    { icon: "🔅", title: T("Lower Brightness"), desc: T("Turn screen brightness to minimum or use a black wallpaper") },
    { icon: "✈️", title: T("Disable Unused Radios"), desc: T("Turn off Bluetooth and NFC if not needed") },
    { icon: "🔋", title: T("Battery Saver Off"), desc: T("Disable battery optimization for BabyCam to prevent interruptions") },
    { icon: "📱", title: T("Lock Screen Streaming"), desc: T("BabyCam continues streaming even when the screen is off") },
    { icon: "🌡️", title: T("Avoid Overheating"), desc: T("Keep the phone in a well-ventilated area. Remove the case if it gets warm") },
  ];

  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 mb-3">
        <BatteryCharging className="h-5 w-5 text-green-400" />
        <h3 className="font-semibold">{T("Battery Optimization Guide")}</h3>
      </div>
      <div className="space-y-3">
        {tips.map((tip, i) => (
          <div key={i} className="flex items-start gap-3">
            <span className="text-lg">{tip.icon}</span>
            <div>
              <p className="text-sm font-medium">{tip.title}</p>
              <p className="text-xs text-muted-foreground">{tip.desc}</p>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
};

export default BatteryGuide;
