const hre = require("hardhat");

async function main() {
  console.log("Deploying DecentralisedBookRental...");

  const BookRental = await hre.ethers.getContractFactory("DecentralisedBookRental");
  const rental = await BookRental.deploy();
  await rental.waitForDeployment();

  const address = await rental.getAddress();
  console.log(`DecentralisedBookRental deployed to: ${address}`);
  console.log(`Owner/Arbitrator: ${(await hre.ethers.getSigners())[0].address}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
