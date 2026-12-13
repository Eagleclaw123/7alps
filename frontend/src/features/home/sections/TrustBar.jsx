

const credentials = [
  {
    id: "01",
    image: "https://res.cloudinary.com/dasvdkncm/image/upload/v1797136978/certificate-1_zioesm.png",
    title: "Certificate of Analysis",
  },
  {
    id: "02",
    image: "https://res.cloudinary.com/dasvdkncm/image/upload/v1797136978/certificate-2_symjtp.png",
    title: "FSSAI",
  },
  {
    id: "03",
    image: "https://res.cloudinary.com/dasvdkncm/image/upload/v1797136978/certificate-3_vvqcz3.png",
    title: "Lab Tested",
  },
  {
    id: "04",
    image: "https://res.cloudinary.com/dasvdkncm/image/upload/v1797136978/certificate-4_amptzy.png",
    title: "Global HRD",
  },
];

const TrustBar = () => {
  return (
    <section
      aria-labelledby="trust-heading"
      className="w-full bg-[#F2EDE3] text-[#201B17]"
    >
      <div className="mx-auto max-w-[1600px] px-5 sm:px-8 lg:px-16">

        <div className="border-y border-[#201B17]/15 py-7 lg:py-10">

          {/* Editorial Section Label */}
          <div className="mb-7 flex items-center gap-3">

            <span className="text-[9px] font-medium uppercase tracking-[0.2em] text-[#201B17]/60">
              Quality & Trust
            </span>
          </div>

          {/* Main Content */}
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">

            {/* Left Editorial Content */}
            <div className="lg:col-span-4">
              <h2
                id="trust-heading"
                className="text-[clamp(2.25rem,3.5vw,3.75rem)] font-normal leading-[0.95] tracking-[-0.06em]"
              >
                Rooted in
                <br />
                <span className="text-[#B6532D]">
                  trust.
                </span>
              </h2>

              <p className="mt-4 max-w-[260px] text-xs leading-relaxed text-[#201B17]/60 sm:text-sm">
                Quality. Transparency. Responsibility.
              </p>
            </div>

            {/* Credentials */}
            <ul className="grid grid-cols-2 gap-y-8 sm:grid-cols-4 lg:col-span-8 lg:gap-y-0">
              {credentials.map((item, index) => (
                <li
                  key={item.id}
                  className={`
                    group relative flex flex-col items-center
                    justify-center px-4 text-center
                    ${index % 2 !== 0
                      ? "border-l border-[#201B17]/10"
                      : ""
                    }
                    ${index === 2
                      ? "sm:border-l sm:border-[#201B17]/10"
                      : ""
                    }
                  `}
                >
                  {/* Original Credential Image */}
                  <div className="flex h-[90px] w-[90px] items-center justify-center lg:h-[110px] lg:w-[110px]">
                    <img
                      src={item.image}
                      alt={item.title}
                      width={110}
                      height={110}
                      loading="lazy"
                      decoding="async"
                      className="
                        h-full w-full object-contain
                        mix-blend-multiply
                        transition-transform duration-500
                        motion-safe:group-hover:scale-105
                      "
                    />
                  </div>

                  {/* Minimal Label */}
                  <span className="mt-4 text-[10px] font-medium uppercase leading-relaxed tracking-[0.08em] text-[#201B17]/70">
                    {item.title}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Editorial Footer */}
        <div className="flex items-center justify-between gap-4 py-3">
          <span className="text-[8px] uppercase tracking-[0.18em] text-[#201B17]/40">
            7 ALP’s Global
          </span>

          <span className="text-right text-[8px] uppercase tracking-[0.18em] text-[#201B17]/40">
            Nature. Quality. Integrity.
          </span>
        </div>

      </div>
    </section>
  );
};

export default TrustBar;

