import ColdTVCore
import SwiftUI

struct CategoriesView: View {
    let api: TwitchAPI
    @Binding var screen: Screen?

    @Environment(Account.self) private var account
    @State private var categories = Loader<[StreamCategory]>()

    var body: some View {
        ScrollView {
            LazyVGrid(
                columns: Array(
                    repeating: GridItem(.flexible(), spacing: Design.columnSpacing, alignment: .top),
                    count: Design.categoryColumns), spacing: 50
            ) {
                ForEach(categories.value ?? []) { category in
                    VStack(alignment: .leading, spacing: 14) {
                        NavigationLink(value: category) {
                            AsyncImage(url: category.imageURL) { $0.resizable() } placeholder: { Color.raised }
                                .aspectRatio(3 / 4, contentMode: .fit)
                        }
                        .buttonStyle(CardStyle())
                        .accessibilityLabel(category.name)
                        Text(category.name).font(.caption).lineLimit(2)
                    }
                }
            }
            .padding(.vertical, 40)
        }
        .scrollClipDisabled()
        .overlay {
            LoadingOverlay(isLoaded: categories.value != nil, error: categories.error, empty: nil)
        }
        .screenBackground()
        .task { await categories.load(account) { try await api.topCategories() } }
        .navigationDestination(for: StreamCategory.self) { category in
            StreamGrid(empty: String(localized: "Nobody is live in \(category.name)"), screen: $screen) {
                try await api.topStreams(categoryID: category.id, languages: $0)
            }
            .navigationTitle(category.name)
        }
    }
}
