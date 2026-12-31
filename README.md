First Regeneration Credit evaluation method. Inspectors can work in two ways: in person, counting trees and species in sample circles, or by satellite, with free public images of the area.

# The project

The goal is to create a project that helps inspectors measure the trees and biodiversity species in a regenerating area.

## Regeneration Credit

This project was created to be an official evaluation method of the Regeneration Credit. It is important to understand the logic behind the token and the Peer-to-Peer certification system to fully understand how Sintropia Method can help the project. 

For further details, read the [whitepaper](https://regenerationcredit.org/resources).

The app reads the regenerators and their areas from the Regeneration Credit v2 contracts, on the Sintrop mainnet. The contract address is in `src/services/blockchain/contracts.ts`.

## The goal

Help inspectors measure the number of trees. This app will create a visual interface so inspectors can use it to count and estimate the number of trees of an area. Only trees with more than 1m and 3cm in diameter must be counted. For the biodiversity, only species planted by the regenerator must be counted.

The app will deliver the result and a report with the justification of the result found.

## How to contribute

Developers are very welcome to review, test and optimize the application code. Run the project locally, create issues with bugs and improvements found and open PR with new code suggestions.

# Getting Started

To run the project locally, follow the steps below:

## Step 1: Start the Metro Server

First, you will need to start **Metro**, the JavaScript _bundler_ that ships _with_ React Native.

To start Metro, run the following command from the _root_ of your React Native project:

```bash
# using npm
npm start

# OR using Yarn
yarn start
```

## Step 2: Start your Application

Let Metro Bundler run in its _own_ terminal. Open a _new_ terminal from the _root_ of your React Native project. Run the following command to start your _Android_ or _iOS_ app:

### For Android

```bash
# using npm
npm run android

# OR using Yarn
yarn android
```

### For iOS

```bash
# using npm
npm run ios

# OR using Yarn
yarn ios
```

If everything is set up _correctly_, you should see your new app running in your _Android Emulator_ or _iOS Simulator_ shortly provided you have set up your emulator/simulator correctly.

This is one way to run your app — you can also run it directly from within Android Studio and Xcode respectively.

## Step 3: Modifying your App

Now that you have successfully run the app, let's modify it.

1. Open `App.tsx` in your text editor of choice and edit some lines.
2. For **Android**: Press the <kbd>R</kbd> key twice or select **"Reload"** from the **Developer Menu** (<kbd>Ctrl</kbd> + <kbd>M</kbd> (on Window and Linux) or <kbd>Cmd ⌘</kbd> + <kbd>M</kbd> (on macOS)) to see your changes!

   For **iOS**: Hit <kbd>Cmd ⌘</kbd> + <kbd>R</kbd> in your iOS Simulator to reload the app and see your changes!

## Congratulations! :tada:

You've successfully run and modified your React Native App. :partying_face:

### Now what?

- If you want to add this new React Native code to an existing application, check out the [Integration guide](https://reactnative.dev/docs/integration-with-existing-apps).
- If you're curious to learn more about React Native, check out the [Introduction to React Native](https://reactnative.dev/docs/getting-started).

# Troubleshooting

If you can't get this to work, see the [Troubleshooting](https://reactnative.dev/docs/troubleshooting) page.

# Learn More

To learn more about React Native, take a look at the following resources:

- [React Native Website](https://reactnative.dev) - learn more about React Native.
- [Getting Started](https://reactnative.dev/docs/environment-setup) - an **overview** of React Native and how setup your environment.
- [Learn the Basics](https://reactnative.dev/docs/getting-started) - a **guided tour** of the React Native **basics**.
- [Blog](https://reactnative.dev/blog) - read the latest official React Native **Blog** posts.
- [`@facebook/react-native`](https://github.com/facebook/react-native) - the Open Source; GitHub **repository** for React Native.
