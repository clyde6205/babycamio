import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Globe } from "lucide-react";
import { ALL_LANGUAGES, LANGUAGES, EXTRA_LANGUAGES, toSupportedLanguage } from "@/i18n";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

interface LanguageSwitcherProps {
  variant?: "light" | "dark";
}

/** Searchable picker for 100+ languages; matches on native or English name and code. */
const LanguageSwitcher = ({ variant = "dark" }: LanguageSwitcherProps) => {
  const { i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const current = toSupportedLanguage(i18n.resolvedLanguage || i18n.language);
  const currentName = ALL_LANGUAGES.find((language) => language.code === current)?.name ?? "English";

  const choose = (code: string) => {
    setOpen(false);
    void i18n.changeLanguage(code);
  };

  const renderItem = (language: (typeof ALL_LANGUAGES)[number]) => (
    <CommandItem
      key={language.code}
      value={`${language.name} ${language.english} ${language.code}`}
      onSelect={() => choose(language.code)}
      className="flex items-center justify-between gap-3"
    >
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium" lang={language.code}>{language.name}</span>
        {language.english !== language.name && (
          <span className="truncate text-xs text-muted-foreground">{language.english}</span>
        )}
      </span>
      {language.code === current && <Check className="h-4 w-4 shrink-0 text-primary" />}
    </CommandItem>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Language: ${currentName}`}
          className={`flex h-9 max-w-[11rem] items-center gap-1.5 rounded-md px-3 text-sm ${
            variant === "light"
              ? "bg-white/10 text-primary-foreground hover:bg-white/20"
              : "bg-muted hover:bg-muted/80"
          }`}
        >
          <Globe className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{currentName}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="end">
        <Command>
          <CommandInput placeholder={`Search ${ALL_LANGUAGES.length} languages…`} />
          <CommandList className="max-h-[60dvh]">
            <CommandEmpty>—</CommandEmpty>
            <CommandGroup>{LANGUAGES.map(renderItem)}</CommandGroup>
            <CommandGroup>{EXTRA_LANGUAGES.map(renderItem)}</CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
};

export default LanguageSwitcher;
