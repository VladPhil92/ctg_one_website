import { VantageHero } from '@/components/credit/VantageHero';
import { VantageCreditOverview } from '@/components/credit/VantageCreditOverview';
import styles from '@/components/credit/Vantage.module.css';

export function VantageCreditSection() {
  return (
    <section id="credito-vantage" aria-labelledby="vantage-credit-title" className="scroll-mt-24 bg-[#050a10] py-16">
      <div className={`${styles.wrap} space-y-12`}>
        <VantageHero home />
        <VantageCreditOverview home />
      </div>
    </section>
  );
}
